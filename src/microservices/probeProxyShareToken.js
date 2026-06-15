import fs from "fs/promises";
import { ProxyAgent, request } from "undici";
import {
  CONTRACT_PO_ENDPOINT_URLS,
  DETAIL_ENDPOINT_URLS,
  OUTPUT_PATHS,
  SMART_SEARCH_URL
} from "../config/appConfig.js";
import { buildPayload as buildSmartSearchPayload } from "../scan/fetchBulkGzip.js";
import {
  buildDetailPayload,
  buildEndpointWithRuntimeToken,
  getDetailEndpointKey
} from "../scan/fetchDetailGzip.js";
import { buildContractListPayload } from "../scan/fetchHoSoGzip.js";
import { readRecordsFile, safeGroupFileName } from "../scan/gzipSupport.js";

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_FLOWS = ["2", "3", "4"];

function parseArgs(argv) {
  const options = {
    proxies: [],
    flows: DEFAULT_FLOWS,
    timeoutMs: DEFAULT_TIMEOUT_MS
  };

  for (const arg of argv) {
    if (arg.startsWith("--proxy=")) {
      options.proxies.push(arg.slice("--proxy=".length));
      continue;
    }
    if (arg === "--direct") {
      options.proxies.push("direct");
      continue;
    }
    if (arg.startsWith("--proxies=")) {
      options.proxies.push(...arg.slice("--proxies=".length).split(","));
      continue;
    }
    if (arg.startsWith("--flows=")) {
      options.flows = arg.slice("--flows=".length).split(",").map((flow) => flow.trim()).filter(Boolean);
      continue;
    }
    if (arg.startsWith("--timeout=")) {
      options.timeoutMs = Number(arg.slice("--timeout=".length));
    }
  }

  options.proxies = options.proxies.map((proxy) => proxy.trim()).filter(Boolean);
  if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) {
    options.timeoutMs = DEFAULT_TIMEOUT_MS;
  }
  return options;
}

function buildHeaders(runtime, body) {
  return {
    ...runtime.headers,
    accept: "application/json, text/plain, */*",
    "accept-encoding": "gzip",
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body)
  };
}

async function readFirstRecord(filePath, predicate = () => true) {
  const rows = await readRecordsFile(filePath);
  if (!Array.isArray(rows)) {
    throw new Error(`${filePath} must contain records.`);
  }
  const record = rows.find(predicate);
  if (!record) {
    throw new Error(`${filePath} does not contain a matching sample record.`);
  }
  return record;
}

async function readProbeSamples() {
  const detailFile = `${OUTPUT_PATHS.byBidFormDir}/ttc-vk-adb.ndjson`;
  return {
    detailRecord: await readFirstRecord(detailFile, (record) => getDetailEndpointKey(record?.bidForm)),
    contractRecord: await readFirstRecord(OUTPUT_PATHS.filteredOutputFile, (record) => record?.notifyNo)
  };
}

function requestWithHardTimeout(task, timeoutMs, label) {
  let timer;
  return Promise.race([
    task(),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`${label} timed out after ${timeoutMs}ms.`);
        error.code = "EPROBE_TIMEOUT";
        reject(error);
      }, timeoutMs);
    })
  ]).finally(() => clearTimeout(timer));
}

async function probeRequest({ proxy, flow, label, url, runtime, payload, timeoutMs }) {
  const isDirect = proxy === "direct";
  const agent = isDirect ? null : new ProxyAgent(proxy);
  const controller = new AbortController();
  const body = JSON.stringify(payload);
  const startedAt = Date.now();
  const abortTimer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await requestWithHardTimeout(
      () => request(url, {
        method: "POST",
        dispatcher: agent ?? undefined,
        signal: controller.signal,
        headers: buildHeaders(runtime, body),
        body,
        headersTimeout: timeoutMs,
        bodyTimeout: timeoutMs
      }),
      timeoutMs,
      label
    );

    const chunks = [];
    let bytes = 0;
    let previewBytes = 0;
    await requestWithHardTimeout(async () => {
      for await (const chunk of response.body) {
        const buffer = Buffer.from(chunk);
        bytes += buffer.length;
        if (previewBytes < 256) {
          const sliceLength = Math.min(buffer.length, 256 - previewBytes);
          chunks.push(buffer.subarray(0, sliceLength));
          previewBytes += sliceLength;
        }
      }
    }, timeoutMs, `${label} body`);

    return {
      proxy,
      flow,
      label,
      ok: response.statusCode >= 200 && response.statusCode < 300,
      statusCode: response.statusCode,
      contentEncoding: response.headers["content-encoding"] ?? null,
      bytes,
      durationMs: Date.now() - startedAt,
      sample: {
        notifyNo: payload?.notifyNo ?? payload?.[0]?.query?.[0]?.keyWord ?? null,
        id: payload?.id ?? null
      }
    };
  } catch (error) {
    return {
      proxy,
      flow,
      label,
      ok: false,
      errorCode: error.code ?? error.name ?? "ERROR",
      errorMessage: error.message,
      durationMs: Date.now() - startedAt
    };
  } finally {
    clearTimeout(abortTimer);
    agent?.destroy();
  }
}

function buildProbeDefinitions(runtime, samples) {
  const detailEndpointKey = getDetailEndpointKey(samples.detailRecord?.bidForm);
  return {
    "2": {
      flow: "2",
      label: "luong-2-smart-search",
      url: runtime.endpoint || buildEndpointWithRuntimeToken(SMART_SEARCH_URL, runtime.token),
      payload: buildSmartSearchPayload(0)
    },
    "3": {
      flow: "3",
      label: `luong-3-detail-${safeGroupFileName(samples.detailRecord?.notifyNo)}`,
      url: buildEndpointWithRuntimeToken(DETAIL_ENDPOINT_URLS[detailEndpointKey], runtime.token),
      payload: buildDetailPayload(samples.detailRecord)
    },
    "4": {
      flow: "4",
      label: `luong-4-hoso-${safeGroupFileName(samples.contractRecord?.notifyNo)}`,
      url: buildEndpointWithRuntimeToken(CONTRACT_PO_ENDPOINT_URLS.list, runtime.token),
      payload: buildContractListPayload(samples.contractRecord)
    }
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.proxies.length === 0) {
    throw new Error("Provide at least one proxy with --proxy=http://host:port or --proxies=a,b.");
  }

  const runtime = JSON.parse(await fs.readFile(OUTPUT_PATHS.runtimeTokenFile, "utf-8"));
  const samples = await readProbeSamples();
  const definitions = buildProbeDefinitions(runtime, samples);

  console.log(JSON.stringify({
    event: "proxy-probe-start",
    proxies: options.proxies.length,
    flows: options.flows,
    timeoutMs: options.timeoutMs,
    tokenSource: OUTPUT_PATHS.runtimeTokenFile
  }));

  for (const proxy of options.proxies) {
    for (const flow of options.flows) {
      const definition = definitions[flow];
      if (!definition) {
        console.log(JSON.stringify({ proxy, flow, ok: false, errorMessage: `Unsupported flow ${flow}.` }));
        continue;
      }
      const result = await probeRequest({
        proxy,
        runtime,
        timeoutMs: options.timeoutMs,
        ...definition
      });
      console.log(JSON.stringify(result));
    }
  }

  console.log(JSON.stringify({ event: "proxy-probe-finished" }));
}

main().catch((error) => {
  console.error(JSON.stringify({
    event: "proxy-probe-failed",
    errorCode: error.code ?? error.name ?? "ERROR",
    errorMessage: error.message
  }));
  process.exitCode = 1;
});
