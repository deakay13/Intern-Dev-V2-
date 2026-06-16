import fs from "fs/promises";
import { createHash } from "crypto";
import { join } from "path";
import { fileURLToPath } from "url";
import { OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import {
  createGzipChunkLogger,
  createJobLogFile,
  durationSummary,
  errorSummary,
  writeJobResult
} from "../logging/jobLogFile.js";
import { getDetailApiGroup, getDetailApiGroupKey } from "./detailApiGroups.js";
import { createContractPoSourceFromFilteredRows } from "./contractPoSource.js";
import {
  assertGzipResponse,
  createNdjsonWriter,
  decodeResponse,
  delay,
  getRecordKey,
  isRetryableStatus,
  readRecordsFile,
  readOrCreateRuntimeToken,
  requestBuffer,
  runWithConcurrency,
  safeGroupFileName,
  writeFileAtomic,
  writeNdjson
} from "./gzipSupport.js";

const GZIP_DIR = OUTPUT_PATHS.gzipDir;
const RAW_DIR = OUTPUT_PATHS.smartSearchRawDir;
const BY_BIDFORM_DIR = OUTPUT_PATHS.byBidFormDir;
const FILTERED_OUTPUT_FILE = OUTPUT_PATHS.filteredOutputFile;
const RAW_PAGES_OUTPUT_FILE = OUTPUT_PATHS.smartSearchRawOutputFile;

const PAGE_START = SCAN_CONFIG.pageStart;
const PAGE_END = SCAN_CONFIG.pageEnd;
const PAGE_SIZE = SCAN_CONFIG.pageSize;
const CONCURRENCY = SCAN_CONFIG.concurrency;
const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const FORCE_REFRESH = SCAN_CONFIG.forceRefresh;
const MERGE_MODE = SCAN_CONFIG.mergeMode;
const EARLY_EXIT_ON_EXISTING = SCAN_CONFIG.earlyExitOnExisting;

const DETAIL_INPUT_FIELDS = [
  "id",
  "notifyId",
  "notifyNo",
  "bidForm",
  "status",
  "statusForNotify"
];

const SOURCE_UPDATE_TIME_FIELDS = [
  "publicDateKqlcnt",
  "publicDateKqmt",
  "decisionDate",
  "publicDate",
  "originalPublicDate"
];

const SOURCE_CHANGE_HASH_EXCLUDED_FIELDS = new Set([
  "sourceUpdatedAt",
  "sourceChangeVersion",
  "sourceChangeHash"
]);

export const SMART_SEARCH_FALLBACK_FIELDS = [
  "approvalStatus",
  "bidCloseDate",
  "bidEstimatePrice",
  "bidEstimatePriceUnit",
  "bidFinalPrice",
  "bidGuaranteeForm",
  "bidGuaranteeValue",
  "bidMode",
  "bidName",
  "bidNo",
  "bidOpenDate",
  "bidPrice",
  "bidPriceUnit",
  "bidRealityOpenDate",
  "bidValidityPeriod",
  "bidValidityPeriodUnit",
  "bidWinningPrice",
  "bidField",
  "bidId",
  "bidoBidStatusDTO",
  "capitalDetail",
  "chapterCode",
  "contractPeriod",
  "contractPeriodUnit",
  "contractType",
  "contractorCode",
  "contractorName",
  "cperiod",
  "cperiodUnit",
  "ctype",
  "decisionAgency",
  "decisionDate",
  "decisionFileId",
  "decisionFileName",
  "decisionNo",
  "formCode",
  "formValue",
  "guaranteeForm",
  "guaranteeValue",
  "investTotal",
  "investTotalUnit",
  "investField",
  "investorCode",
  "investorName",
  "isDomestic",
  "isInternet",
  "isMultiLot",
  "isPass",
  "locations",
  "lotEstimatePrice",
  "lotName",
  "lotNo",
  "notifyNoStand",
  "notifyVersion",
  "numBidderJoin",
  "numBidderTech",
  "numClarifyReq",
  "numPetition",
  "numPetitionHsmt",
  "numPetitionKqlcnt",
  "numPetitionLcnt",
  "originalPublicDate",
  "planName",
  "planNo",
  "planType",
  "pName",
  "priceInit",
  "priceStep",
  "processApply",
  "procuringEntityCode",
  "procuringEntityName",
  "projectName",
  "publicDate",
  "publicDateKqlcnt",
  "publicDateKqmt",
  "reofferCloseDate",
  "reofferDate",
  "reofferOpenDate",
  "reofferPrice",
  "reofferPriceFinal",
  "reofferTimes",
  "times",
  "totalPrice",
  "type",
  "unitPrice",
  "winningCode",
  "winningContractorName",
  "winningPrice",
  "workType",
  "stepCode",
  "techReqId",
  "inputResultId"
];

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

export function buildPayload(pageNumber) {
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

async function ensurePageOutputDirs() {
  await fs.mkdir(GZIP_DIR, { recursive: true });
  await fs.mkdir(RAW_DIR, { recursive: true });
}

async function writeRawPagesFile(pages) {
  const writer = await createNdjsonWriter(RAW_PAGES_OUTPUT_FILE);
  try {
    for (const pageNumber of pages) {
      await writer.append({
        pageNumber,
        response: await readPageJsonFromGzip(join(GZIP_DIR, pageFileName(pageNumber)))
      });
    }
    return await writer.finish();
  } catch (error) {
    await writer.abort();
    throw error;
  }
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

function parseDateMs(value) {
  if (!value) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stableJsonValue(value) {
  if (Array.isArray(value)) {
    return value.map(stableJsonValue);
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.keys(value)
    .sort()
    .reduce((stable, key) => {
      if (!SOURCE_CHANGE_HASH_EXCLUDED_FIELDS.has(key)) {
        stable[key] = stableJsonValue(value[key]);
      }
      return stable;
    }, {});
}

export function resolveSmartSearchUpdatedAt(record) {
  let latestMs = null;

  for (const field of SOURCE_UPDATE_TIME_FIELDS) {
    const timestamp = parseDateMs(record?.[field]);
    if (timestamp !== null && (latestMs === null || timestamp > latestMs)) {
      latestMs = timestamp;
    }
  }

  return latestMs === null ? null : new Date(latestMs).toISOString();
}

export function createSmartSearchChangeHash(record) {
  return createHash("sha256")
    .update(JSON.stringify(stableJsonValue(record ?? {})))
    .digest("hex");
}

export function enrichSmartSearchRecord(record) {
  const sourceUpdatedAt = resolveSmartSearchUpdatedAt(record);
  const sourceChangeVersion = record?.notifyVersion == null ? null : String(record.notifyVersion);
  const enriched = {
    ...record,
    sourceUpdatedAt,
    sourceChangeVersion
  };
  return {
    ...enriched,
    sourceChangeHash: createSmartSearchChangeHash(enriched)
  };
}

export function pickSearchFields(record) {
  const picked = Object.fromEntries(
    DETAIL_INPUT_FIELDS.map((field) => [field, record?.[field] ?? null])
  );

  for (const field of SMART_SEARCH_FALLBACK_FIELDS) {
    if (record && Object.prototype.hasOwnProperty.call(record, field)) {
      picked[field] = record[field];
    }
  }

  return enrichSmartSearchRecord(picked);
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
      timeoutMs: REQUEST_TIMEOUT_MS,
      flowKey: "smart-search"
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
  assertGzipResponse(response, `Page ${pageNumber}`);
  const decodedBuffer = response.decodedBuffer ?? decodeResponse(response.buffer, response.headers["content-encoding"]);
  const decodedText = decodedBuffer.toString("utf-8");
  const json = JSON.parse(decodedText);
  if (!json?.page || !Array.isArray(json.page.content)) {
    throw new Error(`Page ${pageNumber} returned an unexpected JSON shape.`);
  }

  await writeFileAtomic(filePath, response.buffer);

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

export async function fetchGzipPageWithResume(runtime, pageNumber, { forceRefresh = false } = {}) {
  await ensurePageOutputDirs();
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

function recordUpdatedAtMs(record) {
  return parseDateMs(record?.sourceUpdatedAt ?? resolveSmartSearchUpdatedAt(record));
}

function recordChangeVersion(record) {
  return record?.sourceChangeVersion ?? (record?.notifyVersion == null ? null : String(record.notifyVersion));
}

function recordChangeHash(record) {
  return record?.sourceChangeHash ?? createSmartSearchChangeHash(enrichSmartSearchRecord(record));
}

export function compareSmartSearchRecordFreshness(existingRecord, candidateRecord) {
  const existingMs = recordUpdatedAtMs(existingRecord);
  const candidateMs = recordUpdatedAtMs(candidateRecord);
  if (existingMs !== null && candidateMs !== null && existingMs !== candidateMs) {
    return candidateMs - existingMs;
  }

  const existingVersion = recordChangeVersion(existingRecord);
  const candidateVersion = recordChangeVersion(candidateRecord);
  if (existingVersion && candidateVersion && existingVersion !== candidateVersion) {
    return candidateVersion.localeCompare(existingVersion, undefined, { numeric: true });
  }

  return 0;
}

export function hasSmartSearchRecordChanged(existingRecord, candidateRecord) {
  if (!existingRecord) {
    return true;
  }

  const freshness = compareSmartSearchRecordFreshness(existingRecord, candidateRecord);
  if (freshness > 0) {
    return true;
  }
  if (freshness < 0) {
    return false;
  }

  return recordChangeHash(existingRecord) !== recordChangeHash(candidateRecord);
}

export function dedupeRecords(records) {
  const unique = [];
  const indexByKey = new Map();
  let duplicateRows = 0;

  for (const record of records) {
    const key = getRecordKey(record);
    if (!key) {
      unique.push(record);
      continue;
    }

    if (indexByKey.has(key)) {
      duplicateRows += 1;
      const existingIndex = indexByKey.get(key);
      if (hasSmartSearchRecordChanged(unique[existingIndex], record)) {
        unique[existingIndex] = record;
      }
      continue;
    }

    indexByKey.set(key, unique.length);
    unique.push(record);
  }

  return { unique, duplicateRows };
}

export function buildExistingRecordIndex(records) {
  const { unique } = dedupeRecords(records);
  return new Map(unique.map((record) => [getRecordKey(record), record]).filter(([key]) => Boolean(key)));
}

async function readExistingFilteredRecords() {
  try {
    const rows = await readRecordsFile(FILTERED_OUTPUT_FILE);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function readExistingRecordIndex() {
  const existingRecords = await readExistingFilteredRecords();
  return buildExistingRecordIndex(existingRecords);
}

export function mergeIncrementalRecords(existingRecords, crawledRecords) {
  const { unique: uniqueCrawled, duplicateRows: duplicateInCrawl } = dedupeRecords(crawledRecords);
  const { unique: uniqueExisting, duplicateRows: duplicateInExisting } = dedupeRecords(existingRecords);
  const existingIndex = buildExistingRecordIndex(uniqueExisting);
  const newRecords = [];
  const updatedRecords = [];
  const replacedExistingKeys = new Set();
  let duplicateExistingSkipped = 0;

  for (const record of uniqueCrawled) {
    const key = getRecordKey(record);

    if (!key) {
      newRecords.push(record);
      continue;
    }

    const existingRecord = existingIndex.get(key);
    if (!existingRecord) {
      existingIndex.set(key, record);
      newRecords.push(record);
      continue;
    }

    if (hasSmartSearchRecordChanged(existingRecord, record)) {
      existingIndex.set(key, record);
      replacedExistingKeys.add(key);
      updatedRecords.push(record);
      continue;
    }

      duplicateExistingSkipped += 1;
  }

  const remainingExisting = uniqueExisting.filter((record) => {
    const key = getRecordKey(record);
    return !key || !replacedExistingKeys.has(key);
  });
  const finalRecords = [...newRecords, ...updatedRecords, ...remainingExisting];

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
      updatedRecords: updatedRecords.length,
      finalRecords: finalRecords.length
    }
  };
}

async function mergeFilteredRecords(crawledRecords) {
  const { unique: uniqueCrawled, duplicateRows: duplicateInCrawl } = dedupeRecords(crawledRecords);

  if (MERGE_MODE === "replace") {
    await writeNdjson(FILTERED_OUTPUT_FILE, uniqueCrawled);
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
  await writeNdjson(FILTERED_OUTPUT_FILE, records);
  return summary;
}

function recordsContainUnchangedExisting(records, existingIndex) {
  if (existingIndex.size === 0) {
    return false;
  }

  return records.some((record) => {
    const key = getRecordKey(record);
    const existingRecord = key ? existingIndex.get(key) : null;
    return existingRecord && !hasSmartSearchRecordChanged(existingRecord, record);
  });
}

function bulkPageGzipLogItem(result) {
  if (result.skipped) {
    return null;
  }
  return {
    id: `page-${result.pageNumber}`,
    pageNumber: result.pageNumber,
    filePath: result.filePath,
    bytes: result.bytes,
    source: "smart-search"
  };
}

async function fetchPageIntoCache(runtime, pageNumber, effectivePageEnd, pageRecords, fetchedPages, gzipChunkLogger) {
  const result = await fetchGzipPageWithResume(runtime, pageNumber, {
    forceRefresh: FORCE_REFRESH
  });
  fetchedPages.push(pageNumber);
  pageRecords.set(pageNumber, result.records);
  const logItem = bulkPageGzipLogItem(result);
  if (logItem) {
    await gzipChunkLogger.add(logItem);
  }
  if (pageNumber % 25 === 0 || pageNumber === effectivePageEnd) {
    console.log(`Fetched page ${pageNumber}/${effectivePageEnd}`);
  }
  return result;
}

async function fetchPendingPages(runtime, pending, effectivePageEnd, existingIndex, logger, gzipChunkLogger) {
  const fetchedPages = [];
  const pageRecords = new Map();
  const useEarlyExit = EARLY_EXIT_ON_EXISTING && MERGE_MODE === "incremental" && existingIndex.size > 0;

  if (!useEarlyExit) {
    await runWithConcurrency(pending, CONCURRENCY, (pageNumber) =>
      fetchPageIntoCache(runtime, pageNumber, effectivePageEnd, pageRecords, fetchedPages, gzipChunkLogger)
    );
    return { fetchedPages, pageRecords, earlyExit: null };
  }

  for (let offset = 0; offset < pending.length; offset += CONCURRENCY) {
    const batch = pending.slice(offset, offset + CONCURRENCY);
    await runWithConcurrency(batch, CONCURRENCY, (pageNumber) =>
      fetchPageIntoCache(runtime, pageNumber, effectivePageEnd, pageRecords, fetchedPages, gzipChunkLogger)
    );

    for (const pageNumber of batch) {
      if (recordsContainUnchangedExisting(pageRecords.get(pageNumber) ?? [], existingIndex)) {
        const earlyExit = {
          enabled: true,
          stoppedAtPage: pageNumber,
          fetchedPages: fetchedPages.length,
          reason: "unchanged-existing-record"
        };
        console.log(`Early exit at page ${pageNumber}: found unchanged existing record.`);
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
    const fileName = group?.fileName ?? `${safeGroupFileName(groupKey)}.ndjson`;
    const filePath = join(BY_BIDFORM_DIR, fileName);
    await writeNdjson(filePath, rows);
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
  const logger = await createJobLogFile("bulk-gzip", FLOW_LOG_CONTEXTS.smartSearchGzip);
  const jobStartedAt = logger.startedAt;
  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: "bulk-smart-search",
    chunkSize: 25
  });
  try {
  const runtime = await readOrCreateRuntimeToken();
  await fs.mkdir(GZIP_DIR, { recursive: true });
  await fs.mkdir(RAW_DIR, { recursive: true });

  const firstPageResult = await fetchGzipPageWithResume(runtime, PAGE_START, { forceRefresh: FORCE_REFRESH });
  const firstPageLogItem = bulkPageGzipLogItem(firstPageResult);
  if (firstPageLogItem) {
    await gzipChunkLogger.add(firstPageLogItem);
  }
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
  const existingRecordIndex = await readExistingRecordIndex();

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
    existingRecordKeys: existingRecordIndex.size,
    validExisting,
    invalidExisting,
    pending: pendingAfterFirstPage.length,
    firstPageLoaded: true
  });

  const firstPageEarlyExit = EARLY_EXIT_ON_EXISTING
    && MERGE_MODE === "incremental"
    && recordsContainUnchangedExisting(firstPageResult.records, existingRecordIndex)
    ? {
        enabled: true,
        stoppedAtPage: PAGE_START,
        fetchedPages: 1,
        reason: "unchanged-existing-record"
      }
    : null;
  if (firstPageEarlyExit) {
    console.log(`Early exit at page ${PAGE_START}: found unchanged existing record.`);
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
        existingRecordIndex,
        logger,
        gzipChunkLogger
      );
  await gzipChunkLogger.flush("bulk-pages-complete");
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

  const rawPagesOutput = await writeRawPagesFile(pagesToMerge);
  const mergeSummary = await mergeFilteredRecords(crawledRecords);
  const filteredRecords = await readRecordsFile(FILTERED_OUTPUT_FILE);
  const detailApiFiles = await writeRecordsByDetailApi(filteredRecords);
  const contractPoSource = SCAN_CONFIG.contractPoSourceMode === "filtered-list-discovery"
    ? {
        outputFile: FILTERED_OUTPUT_FILE,
        records: filteredRecords,
        stats: {
          sourceMode: SCAN_CONFIG.contractPoSourceMode,
          sourceRows: filteredRecords.length,
          selectedSourceRecords: filteredRecords.length,
          skipped: true,
          reason: "contract-list-and-detail-run-in-scan-gzip-hoso-pipeline"
        },
        contractSearch: null
      }
    : await createContractPoSourceFromFilteredRows(filteredRecords, runtime, logger);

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
    rawDir: RAW_DIR,
    rawOutputFile: rawPagesOutput.outputFile,
    rawOutputRows: rawPagesOutput.rows,
    filteredOutputFile: FILTERED_OUTPUT_FILE,
    contractPoSourceFile: contractPoSource.outputFile,
    contractPoSource: {
      records: contractPoSource.records.length,
      stats: contractPoSource.stats,
      contractSearch: contractPoSource.contractSearch
    },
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
    rawOutputFile: rawPagesOutput.outputFile,
    rawOutputRows: rawPagesOutput.rows,
    detailApiFiles,
    contractPoSource: {
      records: contractPoSource.records.length,
      stats: contractPoSource.stats,
      contractSearch: contractPoSource.contractSearch
    }
  });
  await writeJobResult(logger, "success", summary);
  return summary;
  } catch (error) {
    await gzipChunkLogger.flush("bulk-job-failed");
    const speed = durationSummary(jobStartedAt);
    await logger.error("bulk job failed", {
      ...speed,
      error: errorSummary(error)
    });
    await writeJobResult(logger, "failed", {
      ...speed,
      error: errorSummary(error)
    });
    throw error;
  }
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
