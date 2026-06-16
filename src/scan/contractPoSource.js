import fs from "fs/promises";
import { join } from "path";
import { CONTRACT_PO_ENDPOINT_URLS, OUTPUT_PATHS, SCAN_CONFIG, SMART_SEARCH_URL } from "../config/appConfig.js";
import { createGzipChunkLogger } from "../logging/jobLogFile.js";
import { pickContractPoFields } from "./contractPoExtractMapper.js";
import {
  assertGzipResponse,
  buildEndpointWithRuntimeToken,
  decodeResponse,
  delay,
  isRetryableStatus,
  readJsonFile,
  readNdjsonFile,
  resolveExistingDataFile,
  requestBuffer,
  runWithConcurrency,
  safeGroupFileName,
  writeFileAtomic,
  writeNdjson
} from "./gzipSupport.js";

const SOURCE_FILTERED_FILE = OUTPUT_PATHS.filteredOutputFile;
const SEARCH_GZIP_DIR = OUTPUT_PATHS.contractPoSearchGzipDir;
const SEARCH_RAW_DIR = OUTPUT_PATHS.contractPoSearchRawDir;
const SEARCH_CLEAN_DIR = OUTPUT_PATHS.contractPoSearchCleanDir;
const LIST_SOURCE_GZIP_DIR = OUTPUT_PATHS.contractPoListSourceGzipDir;
const LIST_SOURCE_RAW_DIR = OUTPUT_PATHS.contractPoListSourceRawDir;
const LIST_SOURCE_CLEAN_DIR = OUTPUT_PATHS.contractPoListSourceCleanDir;

const PAGE_START = SCAN_CONFIG.pageStart;
const PAGE_END = SCAN_CONFIG.pageEnd;
const PAGE_SIZE = SCAN_CONFIG.pageSize;
const CONCURRENCY = SCAN_CONFIG.contractPoConcurrency;
const REQUEST_DELAY_MS = Math.max(0, SCAN_CONFIG.contractPoRequestDelayMs);
const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const FORCE_REFRESH = SCAN_CONFIG.forceRefresh;
const MAX_ATTEMPTS = SCAN_CONFIG.contractPoMaxAttempts;

export const CONTRACT_PO_CONTRACT_SEARCH_SOURCE_FILE = join(SEARCH_CLEAN_DIR, "contract-source.ndjson");
export const CONTRACT_PO_LIST_SOURCE_FILE = join(LIST_SOURCE_CLEAN_DIR, "contract-list-source.ndjson");
export const CONTRACT_PO_SOURCE_FILE = SCAN_CONFIG.contractPoSourceMode === "filtered-list-discovery"
  ? CONTRACT_PO_LIST_SOURCE_FILE
  : CONTRACT_PO_CONTRACT_SEARCH_SOURCE_FILE;

const CONTRACT_SEARCH_FIELDS = [
  "id",
  "notifyNo",
  "notifyId",
  "bidNo",
  "bidForm",
  "bidMode",
  "bidName",
  "investField",
  "isInternet",
  "publicDate",
  "originalPublicDate",
  "bidCloseDate",
  "status",
  "statusForNotify",
  "investorName",
  "investorCode",
  "stepCode",
  "type",
  "winningCode",
  "winningContractorName",
  "contractCode",
  "contractNo",
  "ctName",
  "contractVersion",
  "contractSignDate",
  "ctPriceAfter",
  "isDomestic"
];

export function pickContractSearchFields(record) {
  return Object.fromEntries(
    CONTRACT_SEARCH_FIELDS
      .filter((field) => Object.prototype.hasOwnProperty.call(record ?? {}, field))
      .map((field) => [field, record[field]])
  );
}

export function normalizeContractPoSourceRecords(records = []) {
  if (!Array.isArray(records)) {
    return [];
  }

  return records
    .map(pickContractSearchFields)
    .filter((record) => Boolean(record.notifyNo));
}

export function buildContractSearchPayload(pageNumber) {
  return [
    {
      pageSize: PAGE_SIZE,
      pageNumber,
      query: [
        {
          index: "es-contractor-selection",
          keyWord: SCAN_CONFIG.keyword,
          matchType: "all-1",
          matchFields: ["notifyNo", "bidName", "contractCode"],
          filters: [
            {
              fieldName: "type",
              searchType: "in",
              fieldValues: ["es-ct-contract"]
            }
          ]
        }
      ]
    }
  ];
}

function contractSearchUrl(runtime) {
  const url = new URL(SMART_SEARCH_URL);
  url.searchParams.set("token", runtime.token ?? "");
  return url.toString();
}

function contractListUrl(runtime) {
  return buildEndpointWithRuntimeToken(CONTRACT_PO_ENDPOINT_URLS.list, runtime.token);
}

function contractSearchPageFileName(pageNumber) {
  return `contract-search-page-${String(pageNumber).padStart(4, "0")}.gz`;
}

function contractSearchRawPageFileName(pageNumber) {
  return `contract-search-page-${String(pageNumber).padStart(4, "0")}.ndjson`;
}

function contractListFileName(input) {
  return `${safeGroupFileName(input?.notifyNo)}.gz`;
}

function contractListRawFileName(input) {
  return `${safeGroupFileName(input?.notifyNo)}.ndjson`;
}

function readContractSearchRecordsFromPageJson(json) {
  return Array.isArray(json?.page?.content) ? json.page.content : [];
}

function pickContractSummary(contract) {
  const fields = [
    "id",
    "notifyId",
    "notifyNo",
    "bidId",
    "bidNo",
    "bidName",
    "investField",
    "bidForm",
    "bidMode",
    "isDomestic",
    "isMultiLot",
    "projectName",
    "contractCode",
    "contractNo",
    "contractVersion",
    "contractName",
    "ctName",
    "contractSignDate",
    "contractType",
    "timeBidding",
    "timeBiddingUnit",
    "contractPeriodText",
    "contractEffectiveDate",
    "contractorCode",
    "contractorName",
    "investorCode",
    "investorName",
    "priceBefore",
    "vatPrice",
    "priceAfter",
    "ctPriceAfter",
    "winningCode",
    "winningContractorName",
    "publicDate",
    "status"
  ];
  return pickContractPoFields(contract, fields);
}

export function buildContractListSourceRecords(input, contracts = [], seenContractIds = new Set()) {
  return contracts
    .map(pickContractSummary)
    .filter((contract) => {
      if (!contract?.id || seenContractIds.has(contract.id)) {
        return false;
      }
      seenContractIds.add(contract.id);
      return true;
    })
    .map((contract) => ({
      notifyNo: input.notifyNo,
      sourceRecords: input.sourceRecords.map(pickContractSearchFields),
      listContract: contract
    }));
}

function contractPoSourceRows(payload) {
  const {
    records = [],
    listRows = [],
    ...metadata
  } = payload;

  return [
    {
      rowType: "metadata",
      ...metadata,
      recordCount: records.length,
      listRowCount: listRows.length
    },
    ...records.map((record) => ({ rowType: "record", record })),
    ...listRows.map((listRow) => ({ rowType: "listRow", listRow }))
  ];
}

export async function writeContractPoSourceFile(filePath, payload) {
  await writeNdjson(filePath, contractPoSourceRows(payload));
}

function contractPoSourcePayloadFromRows(rows, filePath) {
  const metadataRow = rows.find((row) => row?.rowType === "metadata");
  if (!metadataRow) {
    throw new Error(`Contract PO source NDJSON must contain metadata row: ${filePath}`);
  }

  const {
    rowType,
    recordCount,
    listRowCount,
    ...metadata
  } = metadataRow;

  return {
    ...metadata,
    records: rows
      .filter((row) => row?.rowType === "record")
      .map((row) => row.record)
      .filter(Boolean),
    listRows: rows
      .filter((row) => row?.rowType === "listRow")
      .map((row) => row.listRow)
      .filter(Boolean)
  };
}

async function readPageJsonFromGzip(filePath) {
  const buffer = await fs.readFile(filePath);
  const decodedText = decodeResponse(buffer, "gzip").toString("utf-8");
  return JSON.parse(decodedText);
}

async function isValidContractSearchPage(filePath) {
  try {
    const json = await readPageJsonFromGzip(filePath);
    return Boolean(json?.page && Array.isArray(json.page.content));
  } catch {
    return false;
  }
}

async function fetchContractSearchPageOnce(runtime, pageNumber) {
  const payload = buildContractSearchPayload(pageNumber);
  const body = JSON.stringify(payload);
  const response = await requestBuffer(
    contractSearchUrl(runtime),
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
      flowKey: "contract-po"
    },
    body
  );

  if (response.statusCode < 200 || response.statusCode >= 300) {
    if (isRetryableStatus(response.statusCode)) {
      const error = new Error(`Contract-search page ${pageNumber} retryable status ${response.statusCode}.`);
      error.retryable = true;
      throw error;
    }

    throw new Error(`Contract-search page ${pageNumber} failed with status ${response.statusCode}.`);
  }

  assertGzipResponse(response, `Contract-search page ${pageNumber}`);
  const decodedBuffer = response.decodedBuffer ?? decodeResponse(response.buffer, response.headers["content-encoding"]);
  const json = JSON.parse(decodedBuffer.toString("utf-8"));
  if (!json?.page || !Array.isArray(json.page.content)) {
    throw new Error(`Contract-search page ${pageNumber} returned an unexpected JSON shape.`);
  }

  const filePath = join(SEARCH_GZIP_DIR, contractSearchPageFileName(pageNumber));
  await writeFileAtomic(filePath, response.buffer);
  await writeNdjson(join(SEARCH_RAW_DIR, contractSearchRawPageFileName(pageNumber)), [json]);

  return {
    pageNumber,
    filePath,
    skipped: false,
    bytes: response.buffer.length,
    pageJson: json,
    records: readContractSearchRecordsFromPageJson(json)
  };
}

async function fetchContractSearchPageWithResume(runtime, pageNumber) {
  const filePath = join(SEARCH_GZIP_DIR, contractSearchPageFileName(pageNumber));
  if (!FORCE_REFRESH && await isValidContractSearchPage(filePath)) {
    const pageJson = await readPageJsonFromGzip(filePath);
    await writeNdjson(join(SEARCH_RAW_DIR, contractSearchRawPageFileName(pageNumber)), [pageJson]);
    return {
      pageNumber,
      filePath,
      skipped: true,
      pageJson,
      records: readContractSearchRecordsFromPageJson(pageJson)
    };
  }

  let attempt = 1;
  while (true) {
    try {
      return await fetchContractSearchPageOnce(runtime, pageNumber);
    } catch (error) {
      const retryable = error.retryable || ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(error.code);
      if (!retryable) {
        throw error;
      }

      if (attempt >= MAX_ATTEMPTS) {
        console.warn(
          `Contract-search page ${pageNumber} stopped after attempt ${attempt}: ${error.message}.`
        );
        throw error;
      }

      console.warn(
        `Contract-search page ${pageNumber} paused after attempt ${attempt}: ${error.message}. Retrying in ${Math.round(RETRY_DELAY_MS / 1000)}s...`
      );
      attempt += 1;
      await delay(RETRY_DELAY_MS);
    }
  }
}

async function readListJsonFromGzip(filePath) {
  const buffer = await fs.readFile(filePath);
  return JSON.parse(decodeResponse(buffer, "gzip").toString("utf-8"));
}

async function isValidContractListFile(filePath) {
  try {
    const json = await readListJsonFromGzip(filePath);
    return Array.isArray(json);
  } catch {
    return false;
  }
}

async function fetchContractListOnce(runtime, input) {
  const payload = { notifyNo: input.notifyNo };
  const body = JSON.stringify(payload);
  const response = await requestBuffer(
    contractListUrl(runtime),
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
      flowKey: "contract-po"
    },
    body
  );

  if (response.statusCode < 200 || response.statusCode >= 300) {
    if (isRetryableStatus(response.statusCode)) {
      const error = new Error(`Contract-list ${input.notifyNo} retryable status ${response.statusCode}.`);
      error.retryable = true;
      throw error;
    }

    throw new Error(`Contract-list ${input.notifyNo} failed with status ${response.statusCode}.`);
  }

  assertGzipResponse(response, `Contract-list ${input.notifyNo}`);
  const decodedBuffer = response.decodedBuffer ?? decodeResponse(response.buffer, response.headers["content-encoding"]);
  const json = JSON.parse(decodedBuffer.toString("utf-8"));
  if (!Array.isArray(json)) {
    throw new Error(`Contract-list ${input.notifyNo} returned an unexpected JSON shape.`);
  }

  const filePath = join(LIST_SOURCE_GZIP_DIR, contractListFileName(input));
  await writeFileAtomic(filePath, response.buffer);
  await writeNdjson(join(LIST_SOURCE_RAW_DIR, contractListRawFileName(input)), [{
    notifyNo: input.notifyNo,
    sourceRecords: input.sourceRecords.map(pickContractSearchFields),
    contracts: json
  }]);

  return {
    notifyNo: input.notifyNo,
    filePath,
    skipped: false,
    bytes: response.buffer.length,
    contracts: json
  };
}

async function fetchContractListWithResume(runtime, input) {
  const filePath = join(LIST_SOURCE_GZIP_DIR, contractListFileName(input));
  if (!FORCE_REFRESH && await isValidContractListFile(filePath)) {
    const contracts = await readListJsonFromGzip(filePath);
    await writeNdjson(join(LIST_SOURCE_RAW_DIR, contractListRawFileName(input)), [{
      notifyNo: input.notifyNo,
      sourceRecords: input.sourceRecords.map(pickContractSearchFields),
      contracts
    }]);
    return {
      notifyNo: input.notifyNo,
      filePath,
      skipped: true,
      bytes: 0,
      contracts
    };
  }

  let attempt = 1;
  while (true) {
    try {
      return await fetchContractListOnce(runtime, input);
    } catch (error) {
      const retryable = error.retryable || ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(error.code);
      if (!retryable) {
        throw error;
      }

      if (attempt >= MAX_ATTEMPTS) {
        console.warn(`Contract-list ${input.notifyNo} stopped after attempt ${attempt}: ${error.message}.`);
        throw error;
      }

      console.warn(
        `Contract-list ${input.notifyNo} paused after attempt ${attempt}: ${error.message}. Retrying in ${Math.round(RETRY_DELAY_MS / 1000)}s...`
      );
      attempt += 1;
      await delay(RETRY_DELAY_MS);
    }
  }
}

function dedupeBy(items, keyFn) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const key = keyFn(item);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(item);
  }
  return result;
}

function groupSourceRecordsByNotifyNo(records) {
  const groups = new Map();
  for (const record of records) {
    const rows = groups.get(record.notifyNo) ?? [];
    rows.push(record);
    groups.set(record.notifyNo, rows);
  }
  return groups;
}

function contractSearchRecordsMatchedCount(contractByNotifyNo) {
  let count = 0;
  for (const records of contractByNotifyNo.values()) {
    count += records.length;
  }
  return count;
}

export function selectContractPoScopedContractRecords(filteredRows = [], contractSearchRows = []) {
  const scopeRecords = normalizeContractPoSourceRecords(filteredRows);
  const scopeByNotifyNo = groupSourceRecordsByNotifyNo(dedupeBy(
    scopeRecords,
    (record) => `${record.notifyNo}:${record.id ?? record.bidNo ?? ""}`
  ));
  const contractRecords = normalizeContractPoSourceRecords(contractSearchRows);
  const contractByNotifyNo = new Map();
  let outOfScopeContractRecords = 0;

  for (const record of contractRecords) {
    if (!scopeByNotifyNo.has(record.notifyNo)) {
      outOfScopeContractRecords += 1;
      continue;
    }
    const rows = contractByNotifyNo.get(record.notifyNo) ?? [];
    rows.push(record);
    contractByNotifyNo.set(record.notifyNo, rows);
  }

  const selectedRecords = [];
  for (const [notifyNo, contractRows] of contractByNotifyNo.entries()) {
    selectedRecords.push(...(scopeByNotifyNo.get(notifyNo) ?? []));
    selectedRecords.push(...contractRows);
  }

  const records = dedupeBy(
    selectedRecords,
    (record) => `${record.notifyNo}:${record.id ?? record.contractCode ?? record.bidNo ?? ""}`
  );

  return {
    records,
    stats: {
      scopeRows: filteredRows.length,
      scopeUsableRecords: scopeRecords.length,
      scopeUniqueNotifyNo: scopeByNotifyNo.size,
      scopeMissingNotifyNo: filteredRows.length - scopeRecords.length,
      contractSearchRows: contractSearchRows.length,
      contractSearchUsableRecords: contractRecords.length,
      contractSearchMissingNotifyNo: contractSearchRows.length - contractRecords.length,
      contractSearchUniqueNotifyNo: new Set(contractRecords.map((record) => record.notifyNo)).size,
      matchedContractSearchRecords: contractSearchRecordsMatchedCount(contractByNotifyNo),
      matchedNotifyNo: contractByNotifyNo.size,
      outOfScopeContractRecords,
      selectedSourceRecords: records.length
    }
  };
}

async function fetchContractSearchRows(runtime, logger) {
  await fs.mkdir(SEARCH_GZIP_DIR, { recursive: true });
  await fs.rm(SEARCH_RAW_DIR, { recursive: true, force: true });
  await fs.rm(SEARCH_CLEAN_DIR, { recursive: true, force: true });
  await fs.mkdir(SEARCH_RAW_DIR, { recursive: true });
  await fs.mkdir(SEARCH_CLEAN_DIR, { recursive: true });

  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: "bulk-contract-search",
    chunkSize: 25
  });

  try {
    const firstPage = await fetchContractSearchPageWithResume(runtime, PAGE_START);
    const firstPageLogItem = firstPage.skipped
      ? null
      : {
          id: `contract-search-page-${firstPage.pageNumber}`,
          pageNumber: firstPage.pageNumber,
          filePath: firstPage.filePath,
          bytes: firstPage.bytes,
          source: "bulk-contract-search"
        };
    if (firstPageLogItem) {
      await gzipChunkLogger.add(firstPageLogItem);
    }

    const detectedTotalPages = Number.isInteger(firstPage.pageJson?.page?.totalPages)
      ? firstPage.pageJson.page.totalPages
      : PAGE_END + 1;
    const detectedPageSize = firstPage.pageJson?.page?.pageSize ?? PAGE_SIZE;
    const effectivePageEnd = Math.min(PAGE_END, Math.max(PAGE_START, detectedTotalPages - 1));
    const pendingPages = Array.from(
      { length: Math.max(0, effectivePageEnd - PAGE_START) },
      (_, index) => PAGE_START + index + 1
    );

    await logger?.info("bulk contract-search started", {
      pageStart: PAGE_START,
      requestedPageEnd: PAGE_END,
      pageEnd: effectivePageEnd,
      requestedPageSize: PAGE_SIZE,
      detectedPageSize,
      detectedTotalPages,
      concurrency: CONCURRENCY,
      requestDelayMs: REQUEST_DELAY_MS,
      forceRefresh: FORCE_REFRESH
    });

    const pageResults = await runWithConcurrency(pendingPages, CONCURRENCY, async (pageNumber, index) => {
      const result = await fetchContractSearchPageWithResume(runtime, pageNumber);
      if (!result.skipped) {
        await gzipChunkLogger.add({
          id: `contract-search-page-${result.pageNumber}`,
          pageNumber: result.pageNumber,
          filePath: result.filePath,
          bytes: result.bytes,
          source: "bulk-contract-search"
        });
      }
      const done = index + 1;
      if (done % 25 === 0 || done === pendingPages.length) {
        console.log(`Fetched contract-search page ${done + 1}/${pendingPages.length + 1}`);
      }
      return result;
    }, {
      minTime: REQUEST_DELAY_MS
    });

    await gzipChunkLogger.flush("bulk-contract-search-complete");

    const records = [
      ...firstPage.records,
      ...pageResults.flatMap((result) => result.records)
    ];
    const skippedPages = (firstPage.skipped ? 1 : 0) + pageResults.filter((result) => result.skipped).length;

    return {
      records,
      stats: {
        pageStart: PAGE_START,
        requestedPageEnd: PAGE_END,
        pageEnd: effectivePageEnd,
        requestedPageSize: PAGE_SIZE,
        detectedPageSize,
        detectedTotalPages,
        concurrency: CONCURRENCY,
        requestDelayMs: REQUEST_DELAY_MS,
        forceRefresh: FORCE_REFRESH,
        pagesLoaded: pendingPages.length + 1,
        pagesFetched: pendingPages.length + 1 - skippedPages,
        pagesSkipped: skippedPages,
        records: records.length
      }
    };
  } catch (error) {
    await gzipChunkLogger.flush("bulk-contract-search-failed");
    throw error;
  }
}

export async function createContractPoSourceFromFilteredRows(filteredRows, runtime, logger) {
  if (!Array.isArray(filteredRows)) {
    throw new Error("Contract PO source builder requires filteredRows array.");
  }

  if (SCAN_CONFIG.contractPoSourceMode === "filtered-list-discovery") {
    return createContractPoListSourceFromFilteredRows(filteredRows, runtime, logger);
  }

  const contractSearch = await fetchContractSearchRows(runtime, logger);
  const selected = selectContractPoScopedContractRecords(filteredRows, contractSearch.records);
  if (selected.records.length === 0) {
    throw new Error("Contract PO contract-search did not match any notifyNo from bulk filtered scope.");
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    sourceMode: "contract-search-filtered",
    sourceFile: SOURCE_FILTERED_FILE,
    stats: selected.stats,
    contractSearch: contractSearch.stats,
    records: selected.records
  };
  await writeContractPoSourceFile(CONTRACT_PO_CONTRACT_SEARCH_SOURCE_FILE, payload);
  await logger?.info("bulk contract-search scoped records selected", {
    contractSearch: contractSearch.stats,
    selected: selected.stats,
    outputFile: CONTRACT_PO_CONTRACT_SEARCH_SOURCE_FILE
  });

  return {
    ...payload,
    outputFile: CONTRACT_PO_CONTRACT_SEARCH_SOURCE_FILE
  };
}

export async function createContractPoListSourceFromFilteredRows(filteredRows, runtime, logger) {
  const normalizedRecords = normalizeContractPoSourceRecords(filteredRows);
  const byNotifyNo = groupSourceRecordsByNotifyNo(dedupeBy(
    normalizedRecords,
    (record) => `${record.notifyNo}:${record.id ?? record.bidNo ?? ""}`
  ));
  const inputs = Array.from(byNotifyNo.keys()).map((notifyNo) => ({
    notifyNo,
    sourceRecords: byNotifyNo.get(notifyNo)
  }));

  if (inputs.length === 0) {
    throw new Error("Contract PO list discovery requires at least one filtered record with notifyNo.");
  }

  await fs.mkdir(LIST_SOURCE_GZIP_DIR, { recursive: true });
  await fs.rm(LIST_SOURCE_RAW_DIR, { recursive: true, force: true });
  await fs.rm(LIST_SOURCE_CLEAN_DIR, { recursive: true, force: true });
  await fs.mkdir(LIST_SOURCE_RAW_DIR, { recursive: true });
  await fs.mkdir(LIST_SOURCE_CLEAN_DIR, { recursive: true });

  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: "bulk-contract-list-discovery",
    chunkSize: 25
  });
  const seenContractIds = new Set();
  const records = [];
  const listRows = [];
  const stats = {
    sourceRows: filteredRows.length,
    sourceUsableRecords: normalizedRecords.length,
    sourceMissingNotifyNo: filteredRows.length - normalizedRecords.length,
    notifyNos: inputs.length,
    listFetched: 0,
    listSkipped: 0,
    listFailures: 0,
    emptyLists: 0,
    contractsFound: 0,
    uniqueContracts: 0,
    selectedSourceRecords: 0,
    concurrency: CONCURRENCY,
    requestDelayMs: REQUEST_DELAY_MS,
    forceRefresh: FORCE_REFRESH
  };

  await logger?.info("bulk contract-list discovery started", stats);

  try {
    await runWithConcurrency(inputs, CONCURRENCY, async (input, index) => {
      const result = await fetchContractListWithResume(runtime, input);
      if (!result.skipped) {
        await gzipChunkLogger.add({
          id: input.notifyNo,
          notifyNo: input.notifyNo,
          filePath: result.filePath,
          bytes: result.bytes,
          source: "bulk-contract-list-discovery"
        });
      }

      const discoveredRecords = buildContractListSourceRecords(input, result.contracts, seenContractIds);
      stats.listFetched += result.skipped ? 0 : 1;
      stats.listSkipped += result.skipped ? 1 : 0;
      stats.contractsFound += result.contracts.length;
      stats.emptyLists += result.contracts.length === 0 ? 1 : 0;
      records.push(...discoveredRecords);

      if (discoveredRecords.length > 0) {
        listRows.push({
          notifyNo: input.notifyNo,
          sourceRecords: input.sourceRecords.map(pickContractSearchFields),
          filePath: result.filePath,
          skipped: result.skipped,
          contracts: result.contracts.map(pickContractSummary)
        });
      }

      if ((index + 1) % 25 === 0 || index + 1 === inputs.length) {
        console.log(`Discovered contract list ${index + 1}/${inputs.length}`);
      }
    }, {
      minTime: REQUEST_DELAY_MS
    });

    stats.uniqueContracts = seenContractIds.size;
    stats.selectedSourceRecords = records.length;

    const payload = {
      generatedAt: new Date().toISOString(),
      sourceMode: "filtered-list-discovery",
      sourceFile: SOURCE_FILTERED_FILE,
      stats,
      records,
      listRows
    };

    await gzipChunkLogger.flush("bulk-contract-list-discovery-complete");
    await writeContractPoSourceFile(CONTRACT_PO_LIST_SOURCE_FILE, payload);
    await logger?.info("bulk contract-list discovery finished", {
      ...stats,
      outputFile: CONTRACT_PO_LIST_SOURCE_FILE
    });

    return {
      ...payload,
      outputFile: CONTRACT_PO_LIST_SOURCE_FILE
    };
  } catch (error) {
    stats.listFailures += 1;
    await gzipChunkLogger.flush("bulk-contract-list-discovery-failed");
    throw error;
  }
}

export async function readContractPoSourceFile() {
  const sourceFile = await resolveExistingDataFile(CONTRACT_PO_SOURCE_FILE);
  const payload = String(sourceFile).toLowerCase().endsWith(".ndjson")
    ? contractPoSourcePayloadFromRows(await readNdjsonFile(sourceFile), sourceFile)
    : await readJsonFile(sourceFile);
  if (!payload || !Array.isArray(payload.records)) {
    throw new Error(`Contract PO source file must contain records array: ${sourceFile}`);
  }
  return payload;
}
