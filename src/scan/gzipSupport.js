import fs from "fs/promises";
import zlib from "zlib";
import { dirname } from "path";
import Bottleneck from "bottleneck";
import { Pool } from "undici";
import { getRuntimeToken } from "../auth/getRuntimeToken.js";
import { OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";

const RUNTIME_TOKEN_FILE = OUTPUT_PATHS.runtimeTokenFile;
const LEGACY_RUNTIME_TOKEN_FILE = OUTPUT_PATHS.legacyRuntimeTokenFile;
const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const pools = new Map();

function getPool(url) {
  const origin = new URL(url).origin;
  if (!pools.has(origin)) {
    pools.set(origin, new Pool(origin, {
      connections: Math.max(1, SCAN_CONFIG.concurrency),
      pipelining: 1
    }));
  }
  return pools.get(origin);
}

function decoderForEncoding(contentEncoding = "") {
  const encoding = String(contentEncoding).toLowerCase();
  if (encoding.includes("gzip")) {
    return zlib.createGunzip();
  }
  if (encoding.includes("br")) {
    return zlib.createBrotliDecompress();
  }
  if (encoding.includes("deflate")) {
    return zlib.createInflate();
  }
  return null;
}

async function collectBody(body, contentEncoding = "") {
  const rawChunks = [];
  const decodedChunks = [];
  const decoder = decoderForEncoding(contentEncoding);
  let decoderError = null;
  let decoderDone = Promise.resolve();

  if (decoder) {
    decoderDone = new Promise((resolve, reject) => {
      decoder.on("data", (chunk) => decodedChunks.push(Buffer.from(chunk)));
      decoder.on("error", (error) => {
        decoderError = error;
        reject(error);
      });
      decoder.on("end", resolve);
    });
  }

  for await (const chunk of body) {
    const buffer = Buffer.from(chunk);
    rawChunks.push(buffer);
    if (decoder) {
      decoder.write(buffer);
    } else {
      decodedChunks.push(buffer);
    }
  }

  if (decoder) {
    decoder.end();
    await decoderDone;
  }
  if (decoderError) {
    throw decoderError;
  }

  return {
    buffer: Buffer.concat(rawChunks),
    decodedBuffer: Buffer.concat(decodedChunks)
  };
}

export async function readJsonFile(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf-8"));
}

export async function writeJson(filePath, value) {
  await fs.mkdir(dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf-8");
}

export async function readOrCreateRuntimeToken() {
  try {
    return await readJsonFile(RUNTIME_TOKEN_FILE);
  } catch {
    try {
      const runtime = await readJsonFile(LEGACY_RUNTIME_TOKEN_FILE);
      await writeJson(RUNTIME_TOKEN_FILE, runtime);
      return runtime;
    } catch {
      const runtime = await getRuntimeToken();
      await writeJson(RUNTIME_TOKEN_FILE, runtime);
      return runtime;
    }
  }
}

export function requestBuffer(url, options, body) {
  const target = new URL(url);
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const pool = getPool(url);

  return pool.request({
    path: `${target.pathname}${target.search}`,
    method: options.method,
    headers: options.headers,
    body,
    bodyTimeout: timeoutMs,
    headersTimeout: timeoutMs
  }).then(async (response) => {
    const { buffer, decodedBuffer } = await collectBody(
      response.body,
      response.headers["content-encoding"]
    );
    return {
      statusCode: response.statusCode ?? 0,
      statusMessage: "",
      headers: response.headers,
      buffer,
      decodedBuffer
    };
  }).catch((error) => {
    if (
      error.code === "UND_ERR_BODY_TIMEOUT" ||
      error.code === "UND_ERR_HEADERS_TIMEOUT" ||
      error.code === "UND_ERR_CONNECT_TIMEOUT"
    ) {
      error.code = "ETIMEDOUT";
      error.message = `Request timed out after ${timeoutMs}ms.`;
    }
    throw error;
  });
}

export function decodeResponse(buffer, contentEncoding = "") {
  const encoding = String(contentEncoding).toLowerCase();
  if (encoding.includes("gzip")) {
    return zlib.gunzipSync(buffer);
  }
  if (encoding.includes("br")) {
    return zlib.brotliDecompressSync(buffer);
  }
  if (encoding.includes("deflate")) {
    return zlib.inflateSync(buffer);
  }
  return buffer;
}

export function toGzipBuffer(responseBuffer, decodedBuffer, contentEncoding = "") {
  return String(contentEncoding).toLowerCase().includes("gzip")
    ? responseBuffer
    : zlib.gzipSync(decodedBuffer);
}

export function isRetryableStatus(statusCode) {
  return statusCode === 0 || statusCode === 408 || statusCode === 425 || statusCode === 429 || statusCode >= 500;
}

export function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function writeFileAtomic(filePath, buffer) {
  const tempFile = `${filePath}.tmp`;
  await fs.writeFile(tempFile, buffer);
  await fs.rename(tempFile, filePath);
}

export async function runWithConcurrency(items, concurrency, worker, options = {}) {
  const maxConcurrent = Math.max(1, Math.min(concurrency, items.length || 1));
  const limiter = new Bottleneck({
    maxConcurrent,
    minTime: Math.max(0, options.minTime ?? 0)
  });
  const results = new Array(items.length);
  await Promise.all(items.map((item, index) =>
    limiter.schedule(async () => {
      results[index] = await worker(item, index);
    })
  ));
  return results;
}

export function getRecordKey(record) {
  return record?.id || record?.notifyId || null;
}

export function safeGroupFileName(value) {
  const normalized = String(value || "UNKNOWN").trim() || "UNKNOWN";
  return normalized.replace(/[^a-zA-Z0-9._-]/g, "_");
}
