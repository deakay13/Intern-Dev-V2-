import { createWriteStream } from "fs";
import fs from "fs/promises";
import zlib from "zlib";
import { dirname } from "path";
import { once } from "events";
import { Transform } from "stream";
import { pipeline } from "stream/promises";
import Bottleneck from "bottleneck";
import { Pool, request } from "undici";
import { getRuntimeToken } from "../auth/getRuntimeToken.js";
import { OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import {
  recordProxyFailure,
  recordProxySuccess,
  resolveProxyRoute
} from "../microservices/localProxyRouter.js";

const RUNTIME_TOKEN_FILE = OUTPUT_PATHS.runtimeTokenFile;
const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const pools = new Map();
const REQUEST_TIMEOUT_ERROR_CODES = new Set([
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_CONNECT_TIMEOUT"
]);
const RETRYABLE_NETWORK_ERROR_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "UND_ERR_SOCKET"
]);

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

async function collectBodyPreview(body, maxBytes = 512) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of body) {
    if (bytes >= maxBytes) {
      continue;
    }
    const buffer = Buffer.from(chunk);
    const remaining = maxBytes - bytes;
    chunks.push(buffer.subarray(0, remaining));
    bytes += Math.min(buffer.length, remaining);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

function gzipCounter(onChunk) {
  return new Transform({
    transform(chunk, encoding, callback) {
      onChunk(chunk.length);
      callback(null, chunk);
    }
  });
}

export function isRetryableNetworkError(error) {
  return RETRYABLE_NETWORK_ERROR_CODES.has(error?.code);
}

function createNormalizedError(error, code, message) {
  const normalized = new Error(message, { cause: error });
  normalized.name = error?.name ?? "Error";
  normalized.code = code;
  normalized.retryable = true;
  if (error?.stack) {
    normalized.stack = error.stack;
  }
  return normalized;
}

function markRetryable(error) {
  try {
    error.retryable = true;
    return error;
  } catch {
    return createNormalizedError(
      error,
      error?.code ?? "EREQUEST_RETRYABLE",
      error?.message ?? "Retryable request error."
    );
  }
}

export function normalizeRequestError(error, timeoutMs) {
  if (REQUEST_TIMEOUT_ERROR_CODES.has(error?.code)) {
    return createNormalizedError(error, "ETIMEDOUT", `Request timed out after ${timeoutMs}ms.`);
  }
  if (error?.name === "AbortError" || error?.code === "UND_ERR_ABORTED") {
    return createNormalizedError(error, "ETIMEDOUT", `Request aborted after ${timeoutMs}ms.`);
  }
  if (isRetryableNetworkError(error)) {
    return markRetryable(error);
  }
  return error;
}

function createRequestAbort(timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    clear() {
      clearTimeout(timer);
    }
  };
}

export async function readJsonFile(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf-8"));
}

export async function writeJson(filePath, value) {
  await fs.mkdir(dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf-8");
}

export function ndjsonPath(filePath) {
  return String(filePath).replace(/\.json$/i, ".ndjson");
}

export function jsonPath(filePath) {
  return String(filePath).replace(/\.ndjson$/i, ".json");
}

async function pathExists(filePath) {
  return fs.access(filePath).then(() => true).catch(() => false);
}

export async function resolveExistingDataFile(filePath) {
  if (await pathExists(filePath)) {
    return filePath;
  }

  const alternatePath = String(filePath).toLowerCase().endsWith(".ndjson")
    ? jsonPath(filePath)
    : ndjsonPath(filePath);
  if (alternatePath !== filePath && await pathExists(alternatePath)) {
    return alternatePath;
  }

  return filePath;
}

export async function readNdjsonFile(filePath) {
  const text = await fs.readFile(filePath, "utf-8");
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

export async function readRecordsFile(filePath) {
  const resolvedPath = await resolveExistingDataFile(filePath);
  if (String(resolvedPath).toLowerCase().endsWith(".ndjson")) {
    return readNdjsonFile(resolvedPath);
  }

  const value = await readJsonFile(resolvedPath);
  if (Array.isArray(value)) {
    return value;
  }
  if (Array.isArray(value?.records)) {
    return value.records;
  }
  throw new Error(`Record file must be an array or NDJSON: ${resolvedPath}`);
}

export async function writeNdjson(filePath, rows) {
  if (!Array.isArray(rows)) {
    throw new Error(`NDJSON writer requires an array: ${filePath}`);
  }
  await fs.mkdir(dirname(filePath), { recursive: true });
  const body = rows.map((row) => JSON.stringify(row)).join("\n");
  await fs.writeFile(filePath, body ? `${body}\n` : "", "utf-8");
}

async function writeStreamChunk(stream, chunk) {
  if (!stream.write(chunk)) {
    await once(stream, "drain");
  }
}

async function closeStream(stream) {
  stream.end();
  await once(stream, "finish");
}

function createNdjsonStreamState(filePath) {
  const tempFile = `${filePath}.tmp`;
  return {
    outputFile: filePath,
    tempFile,
    stream: createWriteStream(tempFile, { encoding: "utf-8" }),
    rows: 0,
    writeChain: Promise.resolve()
  };
}

export async function createNdjsonWriter(filePath) {
  await fs.mkdir(dirname(filePath), { recursive: true });
  const state = createNdjsonStreamState(filePath);

  return {
    outputFile: filePath,
    append(row) {
      if (row === undefined) {
        return state.writeChain;
      }
      state.writeChain = state.writeChain.then(async () => {
        await writeStreamChunk(state.stream, `${JSON.stringify(row)}\n`);
        state.rows += 1;
      });
      return state.writeChain;
    },
    async finish() {
      await state.writeChain;
      await closeStream(state.stream);
      await fs.rm(filePath, { force: true });
      await fs.rename(state.tempFile, filePath);
      return { outputFile: filePath, rows: state.rows };
    },
    async abort() {
      state.stream.destroy();
      await fs.rm(state.tempFile, { force: true });
    }
  };
}

export async function createOrderedNdjsonWriter(filePath) {
  await fs.mkdir(dirname(filePath), { recursive: true });
  const state = {
    ...createNdjsonStreamState(filePath),
    nextIndex: 0,
    pending: new Map()
  };

  async function flushPendingRows() {
    while (state.pending.has(state.nextIndex)) {
      const row = state.pending.get(state.nextIndex);
      state.pending.delete(state.nextIndex);
      await writeStreamChunk(state.stream, `${JSON.stringify(row)}\n`);
      state.nextIndex += 1;
      state.rows += 1;
    }
  }

  return {
    outputFile: filePath,
    append(index, row) {
      if (row === undefined) {
        return state.writeChain;
      }
      state.pending.set(index, row);
      state.writeChain = state.writeChain.then(flushPendingRows);
      return state.writeChain;
    },
    async finish(label = "NDJSON") {
      await state.writeChain;
      if (state.pending.size > 0) {
        throw new Error(`Cannot finish ${label}: ${state.pending.size} rows are out of order.`);
      }
      await closeStream(state.stream);
      await fs.rm(filePath, { force: true });
      await fs.rename(state.tempFile, filePath);
      return { outputFile: filePath, rows: state.rows, extracted: state.rows };
    },
    async abort() {
      state.stream.destroy();
      await fs.rm(state.tempFile, { force: true });
    }
  };
}

export async function readOrCreateRuntimeToken() {
  try {
    return await readJsonFile(RUNTIME_TOKEN_FILE);
  } catch {
    const runtime = await getRuntimeToken();
    await writeJson(RUNTIME_TOKEN_FILE, runtime);
    return runtime;
  }
}

export function buildEndpointWithRuntimeToken(baseUrl, token) {
  const url = new URL(baseUrl);
  if (url.searchParams.has("token")) {
    url.searchParams.set("token", token ?? "");
  }
  return url.toString();
}

export function requestBuffer(url, options, body) {
  const target = new URL(url);
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const route = resolveProxyRoute(options.flowKey);
  const abort = createRequestAbort(timeoutMs);
  const requestOptions = {
    method: options.method,
    headers: options.headers,
    body,
    signal: abort.signal,
    bodyTimeout: timeoutMs,
    headersTimeout: timeoutMs
  };
  const requestPromise = route.dispatcher
    ? request(url, { ...requestOptions, dispatcher: route.dispatcher })
    : getPool(url).request({
      path: `${target.pathname}${target.search}`,
      ...requestOptions
    });

  return requestPromise.then(async (response) => {
    const { buffer, decodedBuffer } = await collectBody(
      response.body,
      response.headers["content-encoding"]
    );
    if (isRetryableStatus(response.statusCode)) {
      recordProxyFailure(route, {
        retryable: true,
        statusCode: response.statusCode
      });
    } else {
      recordProxySuccess(route);
    }
    return {
      statusCode: response.statusCode ?? 0,
      statusMessage: "",
      headers: response.headers,
      buffer,
      decodedBuffer
    };
  }).catch((error) => {
    const normalizedError = normalizeRequestError(error, timeoutMs);
    recordProxyFailure(route, normalizedError);
    throw normalizedError;
  }).finally(() => {
    abort.clear();
  });
}

export function isGzipContentEncoding(contentEncoding = "") {
  return String(contentEncoding ?? "").toLowerCase().includes("gzip");
}

function nonGzipResponseError({ response, label, contentEncoding, decodedBuffer }) {
  const error = new Error(
    `${label} was not returned as gzip. content-encoding=${contentEncoding || "none"}.`
  );
  error.code = "ENON_GZIP_RESPONSE";
  error.retryable = true;
  error.statusCode = response.statusCode ?? null;
  error.contentEncoding = contentEncoding || null;
  error.responsePreview = decodedBuffer
    ? decodedBuffer.toString("utf-8", 0, Math.min(decodedBuffer.length, 160))
    : "";
  return error;
}

function assertJsonObjectLike(decodedBuffer, response, label, contentEncoding) {
  let json;
  try {
    json = JSON.parse(decodedBuffer.toString("utf-8"));
  } catch {
    throw nonGzipResponseError({ response, label, contentEncoding, decodedBuffer });
  }

  if (!json || typeof json !== "object") {
    throw nonGzipResponseError({ response, label, contentEncoding, decodedBuffer });
  }
}

function gzipJsonBuffer(decodedBuffer, response, label, contentEncoding) {
  assertJsonObjectLike(decodedBuffer, response, label, contentEncoding);
  return zlib.gzipSync(decodedBuffer);
}

export function normalizeNonGzipJsonResponse(response, label = "response") {
  const contentEncoding = response.headers?.["content-encoding"] ?? "";
  if (isGzipContentEncoding(contentEncoding)) {
    return false;
  }

  const decodedBuffer = response.decodedBuffer ?? decodeResponse(response.buffer, contentEncoding);
  const gzippedBuffer = gzipJsonBuffer(decodedBuffer, response, label, contentEncoding);
  response.buffer = gzippedBuffer;
  response.decodedBuffer = decodedBuffer;
  response.originalContentEncoding = contentEncoding || null;
  response.normalizedFromNonGzipJson = true;
  response.headers = {
    ...(response.headers ?? {}),
    "content-encoding": "gzip",
    "x-original-content-encoding": contentEncoding || "none"
  };
  return true;
}

export function assertGzipResponse(response, label = "response") {
  if (isGzipContentEncoding(response.headers?.["content-encoding"])) {
    return;
  }

  normalizeNonGzipJsonResponse(response, label);
}

export async function requestGzipToFile(url, options, body, filePath, label = "response") {
  const target = new URL(url);
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const route = resolveProxyRoute(options.flowKey);
  const abort = createRequestAbort(timeoutMs);
  const requestOptions = {
    method: options.method,
    headers: options.headers,
    body,
    signal: abort.signal,
    bodyTimeout: timeoutMs,
    headersTimeout: timeoutMs
  };

  try {
    const response = await (route.dispatcher
      ? request(url, { ...requestOptions, dispatcher: route.dispatcher })
      : getPool(url).request({
        path: `${target.pathname}${target.search}`,
        ...requestOptions
      }));

    if (response.statusCode < 200 || response.statusCode >= 300) {
      const preview = await collectBodyPreview(response.body);
      const error = new Error(`${label} failed with status ${response.statusCode}.`);
      error.retryable = isRetryableStatus(response.statusCode);
      error.statusCode = response.statusCode;
      error.responsePreview = preview;
      throw error;
    }

    const contentEncoding = response.headers["content-encoding"] ?? "";
    if (!isGzipContentEncoding(contentEncoding)) {
      const { decodedBuffer } = await collectBody(response.body, contentEncoding);
      const gzippedBuffer = gzipJsonBuffer(decodedBuffer, {
        statusCode: response.statusCode
      }, label, contentEncoding);
      await writeFileAtomic(filePath, gzippedBuffer);

      recordProxySuccess(route);
      return {
        statusCode: response.statusCode ?? 0,
        headers: {
          ...response.headers,
          "content-encoding": "gzip",
          "x-original-content-encoding": contentEncoding || "none"
        },
        filePath,
        bytes: gzippedBuffer.length,
        contentEncoding: "gzip",
        originalContentEncoding: contentEncoding || null,
        normalizedFromNonGzipJson: true
      };
    }

    await fs.mkdir(dirname(filePath), { recursive: true });
    const tempFile = `${filePath}.tmp`;
    let bytes = 0;
    try {
      await pipeline(
        response.body,
        gzipCounter((chunkBytes) => {
          bytes += chunkBytes;
        }),
        createWriteStream(tempFile)
      );
      await fs.rename(tempFile, filePath);
    } catch (error) {
      await fs.rm(tempFile, { force: true });
      throw error;
    }

    recordProxySuccess(route);
    return {
      statusCode: response.statusCode ?? 0,
      headers: response.headers,
      filePath,
      bytes,
      contentEncoding
    };
  } catch (error) {
    const normalizedError = normalizeRequestError(error, timeoutMs);
    recordProxyFailure(route, normalizedError);
    throw normalizedError;
  } finally {
    abort.clear();
  }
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

export async function runWithAdaptiveConcurrency(items, concurrency, worker, options = {}) {
  if (items.length === 0) {
    return [];
  }

  const maxConcurrent = Math.max(1, Math.min(concurrency, items.length));
  const minConcurrent = Math.max(1, Math.min(options.minConcurrency ?? 1, maxConcurrent));
  let currentConcurrent = Math.max(
    minConcurrent,
    Math.min(options.initialConcurrency ?? Math.max(1, maxConcurrent - 1), maxConcurrent)
  );
  const minTime = Math.max(0, options.minTime ?? 0);
  const stableSuccesses = Math.max(1, options.stableSuccesses ?? Math.max(10, maxConcurrent * 5));
  const shortCooldownMs = Math.max(0, options.shortCooldownMs ?? 0);
  const isFailureResult = options.isFailureResult ?? ((result) => Boolean(result?.failed));
  const results = new Array(items.length);

  let active = 0;
  let nextIndex = 0;
  let finished = 0;
  let stableCounter = 0;
  let lastLaunchAt = 0;
  let pausedUntil = 0;

  return new Promise((resolve, reject) => {
    let rejected = false;
    let launchTimer = null;

    function notifyAdjustment(event) {
      if (typeof options.onAdjustment === "function") {
        options.onAdjustment(event);
      }
    }

    function schedule() {
      if (rejected) {
        return;
      }
      if (finished === items.length) {
        resolve(results);
        return;
      }
      if (launchTimer) {
        return;
      }

      while (active < currentConcurrent && nextIndex < items.length) {
        const now = Date.now();
        const waitMs = Math.max(minTime - (now - lastLaunchAt), pausedUntil - now, 0);
        if (waitMs > 0) {
          launchTimer = setTimeout(() => {
            launchTimer = null;
            schedule();
          }, waitMs);
          return;
        }

        launch(nextIndex);
        nextIndex += 1;
      }
    }

    function recordFailure() {
      const previous = currentConcurrent;
      currentConcurrent = Math.max(minConcurrent, Math.floor(currentConcurrent / 2));
      stableCounter = 0;
      if (shortCooldownMs > 0) {
        pausedUntil = Math.max(pausedUntil, Date.now() + shortCooldownMs);
      }
      if (currentConcurrent !== previous) {
        notifyAdjustment({
          type: "decrease",
          concurrency: currentConcurrent,
          previousConcurrency: previous,
          pausedMs: shortCooldownMs
        });
      }
    }

    function recordSuccess() {
      stableCounter += 1;
      if (stableCounter < stableSuccesses || currentConcurrent >= maxConcurrent) {
        return;
      }
      const previous = currentConcurrent;
      currentConcurrent += 1;
      stableCounter = 0;
      notifyAdjustment({
        type: "increase",
        concurrency: currentConcurrent,
        previousConcurrency: previous
      });
    }

    function launch(index) {
      active += 1;
      lastLaunchAt = Date.now();
      Promise.resolve(worker(items[index], index))
        .then((result) => {
          results[index] = result;
          active -= 1;
          finished += 1;
          if (isFailureResult(result)) {
            recordFailure();
          } else {
            recordSuccess();
          }
          schedule();
        })
        .catch((error) => {
          active -= 1;
          rejected = true;
          reject(error);
        });
    }

    schedule();
  });
}

export function getRecordKey(record) {
  return record?.id || record?.notifyId || null;
}

export function safeGroupFileName(value) {
  const normalized = String(value || "UNKNOWN").trim() || "UNKNOWN";
  return normalized.replace(/[^a-zA-Z0-9._-]/g, "_");
}
