import fs from "fs/promises";
import { join } from "path";
import { fileURLToPath } from "url";
import { OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import { createJobLogFile, durationSummary } from "../logging/jobLogFile.js";
import { getDetailApiGroup, getDetailApiGroupKey } from "./detailApiGroups.js";
import {
  decodeResponse,
  delay,
  getRecordKey,
  isRetryableStatus,
  readJsonFile,
  readOrCreateRuntimeToken,
  requestBuffer,
  runWithConcurrency,
  safeGroupFileName,
  toGzipBuffer,
  writeFileAtomic,
  writeJson
} from "./gzipSupport.js";

const GZIP_DIR = OUTPUT_PATHS.gzipDir;
const BY_BIDFORM_DIR = OUTPUT_PATHS.byBidFormDir;
const FILTERED_OUTPUT_FILE = OUTPUT_PATHS.filteredOutputFile;

const PAGE_START = SCAN_CONFIG.pageStart;
const PAGE_END = SCAN_CONFIG.pageEnd;
const PAGE_SIZE = SCAN_CONFIG.pageSize;
const CONCURRENCY = SCAN_CONFIG.concurrency;
const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const FORCE_REFRESH = SCAN_CONFIG.forceRefresh;
const MERGE_MODE = SCAN_CONFIG.mergeMode;
const EARLY_EXIT_ON_EXISTING = SCAN_CONFIG.earlyExitOnExisting;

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

async function readPageJsonFromGzip(filePath) {
  const buffer = await fs.readFile(filePath);
  const decodedText = decodeResponse(buffer, "gzip").toString("utf-8");
  return JSON.parse(decodedText);
}

function readFilteredRecordsFromPageJson(json) {
  const content = Array.isArray(json?.page?.content) ? json.page.content : [];
  return content.map(pickSearchFields);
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
  const decodedBuffer = response.decodedBuffer ?? decodeResponse(response.buffer, response.headers["content-encoding"]);
  const decodedText = decodedBuffer.toString("utf-8");
  const json = JSON.parse(decodedText);
  if (!json?.page || !Array.isArray(json.page.content)) {
    throw new Error(`Page ${pageNumber} returned an unexpected JSON shape.`);
  }

  await writeFileAtomic(
    filePath,
    toGzipBuffer(response.buffer, decodedBuffer, response.headers["content-encoding"])
  );

  return {
    pageNumber,
    filePath,
    statusCode: response.statusCode,
    contentEncoding: response.headers["content-encoding"] ?? null,
    bytes: response.buffer.length,
    pageJson: json,
    records: readFilteredRecordsFromPageJson(json)
  };
}

async function fetchGzipPageWithResume(runtime, pageNumber, { forceRefresh = false } = {}) {
  const filePath = join(GZIP_DIR, pageFileName(pageNumber));
  if (!forceRefresh && await isValidGzipPage(filePath)) {
    const pageJson = await readPageJsonFromGzip(filePath);
    return {
      pageNumber,
      filePath,
      skipped: true,
      pageJson,
      records: readFilteredRecordsFromPageJson(pageJson)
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

export { getRecordKey };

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

async function readExistingRecordKeys() {
  const existingRecords = await readExistingFilteredRecords();
  return new Set(existingRecords.map(getRecordKey).filter(Boolean));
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

function recordsContainExistingKey(records, existingKeys) {
  if (existingKeys.size === 0) {
    return false;
  }

  return records.some((record) => {
    const key = getRecordKey(record);
    return key && existingKeys.has(key);
  });
}

async function fetchPageIntoCache(runtime, pageNumber, effectivePageEnd, pageRecords, fetchedPages) {
  const result = await fetchGzipPageWithResume(runtime, pageNumber, {
    forceRefresh: FORCE_REFRESH
  });
  fetchedPages.push(pageNumber);
  pageRecords.set(pageNumber, result.records);
  if (pageNumber % 25 === 0 || pageNumber === effectivePageEnd) {
    console.log(`Fetched page ${pageNumber}/${effectivePageEnd}`);
  }
  return result;
}

async function fetchPendingPages(runtime, pending, effectivePageEnd, existingKeys, logger) {
  const fetchedPages = [];
  const pageRecords = new Map();
  const useEarlyExit = EARLY_EXIT_ON_EXISTING && MERGE_MODE === "incremental" && existingKeys.size > 0;

  if (!useEarlyExit) {
    await runWithConcurrency(pending, CONCURRENCY, (pageNumber) =>
      fetchPageIntoCache(runtime, pageNumber, effectivePageEnd, pageRecords, fetchedPages)
    );
    return { fetchedPages, pageRecords, earlyExit: null };
  }

  for (let offset = 0; offset < pending.length; offset += CONCURRENCY) {
    const batch = pending.slice(offset, offset + CONCURRENCY);
    await runWithConcurrency(batch, CONCURRENCY, (pageNumber) =>
      fetchPageIntoCache(runtime, pageNumber, effectivePageEnd, pageRecords, fetchedPages)
    );

    for (const pageNumber of batch) {
      if (recordsContainExistingKey(pageRecords.get(pageNumber) ?? [], existingKeys)) {
        const earlyExit = {
          enabled: true,
          stoppedAtPage: pageNumber,
          fetchedPages: fetchedPages.length,
          reason: "existing-record"
        };
        console.log(`Early exit at page ${pageNumber}: found existing record.`);
        await logger.info("bulk early exit", earlyExit);
        return { fetchedPages, pageRecords, earlyExit };
      }
    }
  }

  return {
    fetchedPages,
    pageRecords,
    earlyExit: {
      enabled: true,
      stoppedAtPage: null,
      fetchedPages: fetchedPages.length,
      reason: "no-existing-record-found"
    }
  };
}

export function groupRecordsByDetailApi(records) {
  const groups = new Map();

  for (const record of records) {
    const groupKey = getDetailApiGroupKey(record?.bidForm) ?? "unsupported";
    if (!groups.has(groupKey)) {
      groups.set(groupKey, []);
    }
    groups.get(groupKey).push(record);
  }

  return groups;
}

async function writeRecordsByDetailApi(records) {
  const groups = groupRecordsByDetailApi(records);
  await fs.rm(BY_BIDFORM_DIR, { recursive: true, force: true });
  await fs.mkdir(BY_BIDFORM_DIR, { recursive: true });

  const summary = [];
  for (const [groupKey, rows] of Array.from(groups.entries()).sort(([left], [right]) => left.localeCompare(right))) {
    const group = getDetailApiGroup(groupKey);
    const fileName = group?.fileName ?? `${safeGroupFileName(groupKey)}.json`;
    const filePath = join(BY_BIDFORM_DIR, fileName);
    await writeJson(filePath, rows);
    summary.push({
      groupKey,
      endpointKey: group?.endpointKey ?? null,
      fileName,
      bidForms: group?.bidForms ?? [],
      rows: rows.length,
      filePath
    });
  }

  return summary;
}

export async function fetchBulkGzip() {
  const logger = await createJobLogFile("bulk-gzip");
  const jobStartedAt = logger.startedAt;
  const runtime = await readOrCreateRuntimeToken();
  await fs.mkdir(GZIP_DIR, { recursive: true });

  const firstPageResult = await fetchGzipPageWithResume(runtime, PAGE_START, { forceRefresh: FORCE_REFRESH });
  const firstPageJson = firstPageResult.pageJson;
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
  const pendingAfterFirstPage = pending.filter((pageNumber) => pageNumber !== PAGE_START);
  const existingRecordKeys = await readExistingRecordKeys();

  console.log(
    `Fetching gzip pages ${PAGE_START}-${effectivePageEnd}, requestedPageSize=${PAGE_SIZE}, detectedPageSize=${detectedPageSize}, concurrency=${CONCURRENCY}, forceRefresh=${FORCE_REFRESH}, mergeMode=${MERGE_MODE}...`
  );
  console.log(
    `Resume scan: validExisting=${validExisting}, invalidExisting=${invalidExisting}, pending=${pendingAfterFirstPage.length}`
  );
  await logger.info("bulk job started", {
    pageStart: PAGE_START,
    requestedPageEnd: PAGE_END,
    pageEnd: effectivePageEnd,
    requestedPageSize: PAGE_SIZE,
    detectedPageSize,
    detectedTotalPages,
    concurrency: CONCURRENCY,
    forceRefresh: FORCE_REFRESH,
    mergeMode: MERGE_MODE,
    earlyExitOnExisting: EARLY_EXIT_ON_EXISTING,
    existingRecordKeys: existingRecordKeys.size,
    validExisting,
    invalidExisting,
    pending: pendingAfterFirstPage.length,
    firstPageLoaded: true
  });

  const firstPageEarlyExit = EARLY_EXIT_ON_EXISTING
    && MERGE_MODE === "incremental"
    && recordsContainExistingKey(firstPageResult.records, existingRecordKeys)
    ? {
        enabled: true,
        stoppedAtPage: PAGE_START,
        fetchedPages: 1,
        reason: "existing-record"
      }
    : null;
  if (firstPageEarlyExit) {
    console.log(`Early exit at page ${PAGE_START}: found existing record.`);
    await logger.info("bulk early exit", firstPageEarlyExit);
  }

  const {
    fetchedPages,
    pageRecords,
    earlyExit
  } = firstPageEarlyExit
    ? { fetchedPages: [], pageRecords: new Map(), earlyExit: firstPageEarlyExit }
    : await fetchPendingPages(
        runtime,
        pendingAfterFirstPage,
        effectivePageEnd,
        existingRecordKeys,
        logger
      );
  pageRecords.set(PAGE_START, firstPageResult.records);
  const pagesToMerge = earlyExit?.stoppedAtPage !== undefined && earlyExit?.stoppedAtPage !== null
    ? pages.filter((pageNumber) => pageNumber <= earlyExit.stoppedAtPage)
    : pages;
  const pagesLoaded = fetchedPages.length + 1;

  console.log("Merging filtered records from downloaded/decoded gzip pages...");
  const crawledRecords = [];
  for (const pageNumber of pagesToMerge) {
    const decodedRecords = pageRecords.get(pageNumber);
    if (decodedRecords) {
      crawledRecords.push(...decodedRecords);
      continue;
    }

    const filePath = join(GZIP_DIR, pageFileName(pageNumber));
    if (!(await isValidGzipPage(filePath))) {
      throw new Error(`Cannot merge because page ${pageNumber} is missing or invalid.`);
    }
    crawledRecords.push(...readFilteredRecordsFromPageJson(await readPageJsonFromGzip(filePath)));
  }

  const mergeSummary = await mergeFilteredRecords(crawledRecords);
  const filteredRecords = await readJsonFile(FILTERED_OUTPUT_FILE);
  const detailApiFiles = await writeRecordsByDetailApi(filteredRecords);

  const speed = durationSummary(jobStartedAt);
  const summary = {
    logFile: logger.filePath,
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
    pagesFetched: pagesLoaded,
    earlyExit,
    recordsWritten: mergeSummary.finalRecords,
    merge: mergeSummary,
    detailApiFiles,
    gzipDir: GZIP_DIR,
    filteredOutputFile: FILTERED_OUTPUT_FILE,
    speed
  };
  await logger.info("bulk job finished", {
    ...speed,
    pages: pagesToMerge.length,
    pagesFetched: pagesLoaded,
    earlyExit,
    validExisting,
    invalidExisting,
    recordsWritten: mergeSummary.finalRecords,
    recordsPerSecond: speed.durationSeconds > 0 ? Number((mergeSummary.finalRecords / speed.durationSeconds).toFixed(3)) : null,
    pagesPerSecond: speed.durationSeconds > 0 ? Number((pagesToMerge.length / speed.durationSeconds).toFixed(3)) : null,
    detailApiFiles
  });
  return summary;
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
