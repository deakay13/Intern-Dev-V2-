import fs from "fs/promises";
import http from "http";
import https from "https";
import zlib from "zlib";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { getRuntimeToken } from "../auth/getRuntimeToken.js";
import { OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";

const GZIP_DIR = OUTPUT_PATHS.gzipDir;
const BY_BIDFORM_DIR = OUTPUT_PATHS.byBidFormDir;
const RUNTIME_TOKEN_FILE = OUTPUT_PATHS.runtimeTokenFile;
const LEGACY_RUNTIME_TOKEN_FILE = OUTPUT_PATHS.legacyRuntimeTokenFile;
const FILTERED_OUTPUT_FILE = OUTPUT_PATHS.filteredOutputFile;

const PAGE_START = SCAN_CONFIG.pageStart;
const PAGE_END = SCAN_CONFIG.pageEnd;
const PAGE_SIZE = SCAN_CONFIG.pageSize;
const CONCURRENCY = SCAN_CONFIG.concurrency;
const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const FORCE_REFRESH = SCAN_CONFIG.forceRefresh;
const MERGE_MODE = SCAN_CONFIG.mergeMode;

const BASE_PAYLOAD = {
  pageSize: PAGE_SIZE,
  pageNumber: PAGE_START,
  query: [
    {
      index: "es-contractor-selection",
      keyWord: SCAN_CONFIG.keyword,
      matchType: "all-1",
      matchFields: ["notifyNo", "bidName"],
      filters: [
        {
          fieldName: "type",
          searchType: "in",
          fieldValues: ["es-notify-contractor"]
        },
        {
          fieldName: "caseKHKQ",
          searchType: "not_in",
          fieldValues: ["1"]
        },
        {
          fieldName: "bidCloseDate",
          searchType: "range",
          from: null,
          to: SCAN_CONFIG.bidCloseDateTo
        },
        {
          fieldName: "statusForNotify",
          searchType: "in",
          fieldValues: [SCAN_CONFIG.statusForNotify]
        }
      ]
    }
  ]
};

async function readJsonFile(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf-8"));
}

async function writeJson(filePath, value) {
  await fs.mkdir(dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf-8");
}

async function readOrCreateRuntimeToken() {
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

function buildPayload(pageNumber) {
  return [
    {
      ...BASE_PAYLOAD,
      pageNumber,
      pageSize: PAGE_SIZE
    }
  ];
}

function pageFileName(pageNumber) {
  return `page-${String(pageNumber).padStart(4, "0")}.gz`;
}

function requestBuffer(url, options, body) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const client = target.protocol === "http:" ? http : https;
    const request = client.request(
      target,
      {
        method: options.method,
        headers: options.headers
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          resolve({
            statusCode: response.statusCode ?? 0,
            statusMessage: response.statusMessage ?? "",
            headers: response.headers,
            buffer: Buffer.concat(chunks)
          });
        });
      }
    );

    request.on("error", reject);
    request.setTimeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS, () => {
      request.destroy(new Error(`Request timed out after ${options.timeoutMs ?? REQUEST_TIMEOUT_MS}ms.`));
    });
    request.write(body);
    request.end();
  });
}

function decodeResponse(buffer, contentEncoding = "") {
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

async function readPageJsonFromGzip(filePath) {
  const buffer = await fs.readFile(filePath);
  const decodedText = decodeResponse(buffer, "gzip").toString("utf-8");
  return JSON.parse(decodedText);
}

function pickSearchFields(record) {
  return {
    id: record?.id ?? null,
    notifyId: record?.notifyId ?? null,
    notifyNo: record?.notifyNo ?? null,
    bidForm: record?.bidForm ?? null,
    status: record?.status ?? null,
    statusForNotify: record?.statusForNotify ?? null
  };
}

function isRetryableStatus(statusCode) {
  return statusCode === 0 || statusCode === 408 || statusCode === 425 || statusCode === 429 || statusCode >= 500;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function writeFileAtomic(filePath, buffer) {
  const tempFile = `${filePath}.tmp`;
  await fs.writeFile(tempFile, buffer);
  await fs.rename(tempFile, filePath);
}

async function isValidGzipPage(filePath) {
  try {
    const json = await readPageJsonFromGzip(filePath);
    return Boolean(json?.page && Array.isArray(json.page.content));
  } catch {
    return false;
  }
}

async function getPendingPages(pages, { forceRefresh = false } = {}) {
  const pending = [];
  let validExisting = 0;
  let invalidExisting = 0;

  for (const pageNumber of pages) {
    const filePath = join(GZIP_DIR, pageFileName(pageNumber));
    const exists = await fs.access(filePath).then(() => true).catch(() => false);

    if (forceRefresh) {
      pending.push(pageNumber);
      if (exists && await isValidGzipPage(filePath)) {
        validExisting += 1;
      } else if (exists) {
        invalidExisting += 1;
      }
      continue;
    }

    if (!exists) {
      pending.push(pageNumber);
      continue;
    }

    if (await isValidGzipPage(filePath)) {
      validExisting += 1;
      continue;
    }

    invalidExisting += 1;
    pending.push(pageNumber);
  }

  return {
    pending,
    validExisting,
    invalidExisting
  };
}

async function fetchGzipPageOnce(runtime, pageNumber) {
  const payload = buildPayload(pageNumber);
  const body = JSON.stringify(payload);
  const response = await requestBuffer(
    runtime.endpoint,
    {
      method: "POST",
      headers: {
        ...runtime.headers,
        accept: "application/json, text/plain, */*",
        "accept-encoding": "gzip",
        "content-type": "application/json",
        "content-length": Buffer.byteLength(body)
      },
      timeoutMs: REQUEST_TIMEOUT_MS
    },
    body
  );

  if (response.statusCode < 200 || response.statusCode >= 300) {
    if (isRetryableStatus(response.statusCode)) {
      const error = new Error(`Page ${pageNumber} retryable status ${response.statusCode}.`);
      error.retryable = true;
      throw error;
    }

    throw new Error(`Page ${pageNumber} failed with status ${response.statusCode}.`);
  }

  const filePath = join(GZIP_DIR, pageFileName(pageNumber));
  const decodedBuffer = decodeResponse(response.buffer, response.headers["content-encoding"]);
  const decodedText = decodedBuffer.toString("utf-8");
  const json = JSON.parse(decodedText);
  if (!json?.page || !Array.isArray(json.page.content)) {
    throw new Error(`Page ${pageNumber} returned an unexpected JSON shape.`);
  }

  const gzipBuffer = String(response.headers["content-encoding"] ?? "").toLowerCase().includes("gzip")
    ? response.buffer
    : zlib.gzipSync(decodedBuffer);
  await writeFileAtomic(filePath, gzipBuffer);

  return {
    pageNumber,
    filePath,
    statusCode: response.statusCode,
    contentEncoding: response.headers["content-encoding"] ?? null,
    bytes: response.buffer.length
  };
}

async function fetchGzipPageWithResume(runtime, pageNumber, { forceRefresh = false } = {}) {
  const filePath = join(GZIP_DIR, pageFileName(pageNumber));
  if (!forceRefresh && await isValidGzipPage(filePath)) {
    return {
      pageNumber,
      filePath,
      skipped: true
    };
  }

  let attempt = 1;
  while (true) {
    try {
      return await fetchGzipPageOnce(runtime, pageNumber);
    } catch (error) {
      const retryable = error.retryable || ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(error.code);
      if (!retryable) {
        throw error;
      }

      console.warn(
        `Page ${pageNumber} paused after attempt ${attempt}: ${error.message}. Retrying in ${Math.round(RETRY_DELAY_MS / 1000)}s...`
      );
      attempt += 1;
      await delay(RETRY_DELAY_MS);
    }
  }
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index], index);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker()
  );

  await Promise.all(workers);
  return results;
}

async function readFilteredRecordsFromGzip(filePath) {
  const json = await readPageJsonFromGzip(filePath);
  const content = Array.isArray(json?.page?.content) ? json.page.content : [];
  return content.map(pickSearchFields);
}

export function getRecordKey(record) {
  return record?.id || record?.notifyId || null;
}

export function dedupeRecords(records) {
  const seen = new Set();
  const unique = [];
  let duplicateRows = 0;

  for (const record of records) {
    const key = getRecordKey(record);
    if (!key) {
      unique.push(record);
      continue;
    }

    if (seen.has(key)) {
      duplicateRows += 1;
      continue;
    }

    seen.add(key);
    unique.push(record);
  }

  return { unique, duplicateRows };
}

async function readExistingFilteredRecords() {
  try {
    const rows = await readJsonFile(FILTERED_OUTPUT_FILE);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export function mergeIncrementalRecords(existingRecords, crawledRecords) {
  const { unique: uniqueCrawled, duplicateRows: duplicateInCrawl } = dedupeRecords(crawledRecords);
  const { unique: uniqueExisting, duplicateRows: duplicateInExisting } = dedupeRecords(existingRecords);
  const existingKeys = new Set(uniqueExisting.map(getRecordKey).filter(Boolean));
  const newRecords = [];
  let duplicateExistingSkipped = 0;

  for (const record of uniqueCrawled) {
    const key = getRecordKey(record);
    if (key && existingKeys.has(key)) {
      duplicateExistingSkipped += 1;
      continue;
    }

    if (key) {
      existingKeys.add(key);
    }
    newRecords.push(record);
  }

  const finalRecords = [...newRecords, ...uniqueExisting];

  return {
    records: finalRecords,
    summary: {
      mode: "incremental",
      mergePolicy: "prepend-new",
      existingRecords: existingRecords.length,
      uniqueExistingRecords: uniqueExisting.length,
      duplicateInExisting,
      crawledRecords: crawledRecords.length,
      duplicateInCrawl,
      duplicateExistingSkipped,
      newRecords: newRecords.length,
      finalRecords: finalRecords.length
    }
  };
}

async function mergeFilteredRecords(crawledRecords) {
  const { unique: uniqueCrawled, duplicateRows: duplicateInCrawl } = dedupeRecords(crawledRecords);

  if (MERGE_MODE === "replace") {
    await writeJson(FILTERED_OUTPUT_FILE, uniqueCrawled);
    return {
      mode: "replace",
      mergePolicy: "replace",
      existingRecords: 0,
      crawledRecords: crawledRecords.length,
      duplicateInCrawl,
      duplicateExistingSkipped: 0,
      newRecords: uniqueCrawled.length,
      finalRecords: uniqueCrawled.length
    };
  };

  const existingRecords = await readExistingFilteredRecords();
  const { records, summary } = mergeIncrementalRecords(existingRecords, crawledRecords);
  await writeJson(FILTERED_OUTPUT_FILE, records);
  return summary;
}

function safeGroupFileName(value) {
  const normalized = String(value || "UNKNOWN").trim() || "UNKNOWN";
  return normalized.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function writeRecordsByBidForm(records) {
  const groups = new Map();

  for (const record of records) {
    const bidForm = record?.bidForm || "UNKNOWN";
    if (!groups.has(bidForm)) {
      groups.set(bidForm, []);
    }
    groups.get(bidForm).push(record);
  }

  await fs.rm(BY_BIDFORM_DIR, { recursive: true, force: true });
  await fs.mkdir(BY_BIDFORM_DIR, { recursive: true });

  const summary = [];
  for (const [bidForm, rows] of Array.from(groups.entries()).sort(([left], [right]) => left.localeCompare(right))) {
    const filePath = join(BY_BIDFORM_DIR, `${safeGroupFileName(bidForm)}.json`);
    await writeJson(filePath, rows);
    summary.push({
      bidForm,
      rows: rows.length,
      filePath
    });
  }

  return summary;
}

export async function fetchBulkGzip() {
  const runtime = await readOrCreateRuntimeToken();
  await fs.mkdir(GZIP_DIR, { recursive: true });

  await fetchGzipPageWithResume(runtime, PAGE_START, { forceRefresh: FORCE_REFRESH });
  const firstPageJson = await readPageJsonFromGzip(join(GZIP_DIR, pageFileName(PAGE_START)));
  const detectedTotalPages = Number.isInteger(firstPageJson?.page?.totalPages)
    ? firstPageJson.page.totalPages
    : PAGE_END + 1;
  const detectedPageSize = firstPageJson?.page?.pageSize ?? PAGE_SIZE;
  const effectivePageEnd = Math.min(PAGE_END, Math.max(PAGE_START, detectedTotalPages - 1));
  const pages = Array.from(
    { length: effectivePageEnd - PAGE_START + 1 },
    (_, index) => PAGE_START + index
  );

  const { pending, validExisting, invalidExisting } = await getPendingPages(pages, {
    forceRefresh: FORCE_REFRESH
  });

  console.log(
    `Fetching gzip pages ${PAGE_START}-${effectivePageEnd}, requestedPageSize=${PAGE_SIZE}, detectedPageSize=${detectedPageSize}, concurrency=${CONCURRENCY}, forceRefresh=${FORCE_REFRESH}, mergeMode=${MERGE_MODE}...`
  );
  console.log(
    `Resume scan: validExisting=${validExisting}, invalidExisting=${invalidExisting}, pending=${pending.length}`
  );

  await runWithConcurrency(pending, CONCURRENCY, async (pageNumber) => {
    const result = await fetchGzipPageWithResume(runtime, pageNumber, {
      forceRefresh: FORCE_REFRESH
    });
    if (pageNumber % 25 === 0 || pageNumber === effectivePageEnd) {
      console.log(`Fetched page ${pageNumber}/${effectivePageEnd}`);
    }
    return result;
  });

  console.log("Decompressing gzip pages and merging filtered records...");
  const crawledRecords = [];
  for (const pageNumber of pages) {
    const filePath = join(GZIP_DIR, pageFileName(pageNumber));
    if (!(await isValidGzipPage(filePath))) {
      throw new Error(`Cannot merge because page ${pageNumber} is missing or invalid.`);
    }

    const records = await readFilteredRecordsFromGzip(filePath);
    crawledRecords.push(...records);
  }

  const mergeSummary = await mergeFilteredRecords(crawledRecords);
  const filteredRecords = await readJsonFile(FILTERED_OUTPUT_FILE);
  const bidFormFiles = await writeRecordsByBidForm(filteredRecords);

  return {
    pageStart: PAGE_START,
    requestedPageEnd: PAGE_END,
    pageEnd: effectivePageEnd,
    requestedPageSize: PAGE_SIZE,
    detectedPageSize,
    detectedTotalPages,
    concurrency: CONCURRENCY,
    forceRefresh: FORCE_REFRESH,
    mergeMode: MERGE_MODE,
    validExisting,
    invalidExisting,
    pagesFetched: pending.length,
    recordsWritten: mergeSummary.finalRecords,
    merge: mergeSummary,
    bidFormFiles,
    gzipDir: GZIP_DIR,
    filteredOutputFile: FILTERED_OUTPUT_FILE
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const summary = await fetchBulkGzip();
    console.log(JSON.stringify(summary, null, 2));
  } catch (error) {
    process.exitCode = 1;
    console.error(`Fetch bulk gzip failed: ${error.message}`);
  }
}
