import fs from "fs/promises";
import { join } from "path";
import { fileURLToPath } from "url";
import {
  CONTRACT_PO_ENDPOINT_URLS,
  OUTPUT_PATHS,
  SCAN_CONFIG
} from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import {
  createGzipChunkLogger,
  createJobLogFile,
  durationSummary,
  writeJobResult
} from "../logging/jobLogFile.js";
import {
  buildContractPoExtractedRow,
  normalizeContractPoListRows,
  pickContractPoFields
} from "./contractPoExtractMapper.js";
import {
  createNdjsonWriter,
  decodeResponse,
  delay,
  readRecordsFile,
  readOrCreateRuntimeToken,
  requestGzipToFile,
  runWithAdaptiveConcurrency,
  runWithConcurrency,
  safeGroupFileName,
  writeJson
} from "./gzipSupport.js";
import { buildEndpointWithRuntimeToken } from "./fetchDetailGzip.js";
import {
  CONTRACT_PO_SOURCE_FILE,
  normalizeContractPoSourceRecords,
  pickContractSearchFields,
  readContractPoSourceFile
} from "./contractPoSource.js";

const SOURCE_FILTERED_FILE = OUTPUT_PATHS.filteredOutputFile;
const SEARCH_GZIP_DIR = OUTPUT_PATHS.contractPoSearchGzipDir;
const SEARCH_RAW_DIR = OUTPUT_PATHS.contractPoSearchRawDir;
const SEARCH_CLEAN_DIR = OUTPUT_PATHS.contractPoSearchCleanDir;
const LIST_GZIP_DIR = OUTPUT_PATHS.contractPoListGzipDir;
const LIST_RAW_DIR = OUTPUT_PATHS.contractPoListRawDir;
const LIST_CLEAN_DIR = OUTPUT_PATHS.contractPoListCleanDir;
const DETAIL_GZIP_DIR = OUTPUT_PATHS.contractPoDetailGzipDir;
const DETAIL_RAW_DIR = OUTPUT_PATHS.contractPoDetailRawDir;
const DETAIL_CLEAN_DIR = OUTPUT_PATHS.contractPoDetailCleanDir;
const LIST_RAW_FILE = join(LIST_RAW_DIR, "contract-po-list.raw.ndjson");
const LIST_CLEAN_FILE = join(LIST_CLEAN_DIR, "contract-po-list.clean.ndjson");
const DETAIL_RAW_FILE = join(DETAIL_RAW_DIR, "contract-po-detail.raw.ndjson");
const DETAIL_CLEAN_FILE = join(DETAIL_CLEAN_DIR, "contract-po-detail.clean.ndjson");
const CONTRACT_SEARCH_CLEAN_FILE = CONTRACT_PO_SOURCE_FILE;
const MANIFEST_FILE = join(OUTPUT_PATHS.contractPoDir, "manifest.json");

const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const LEGACY_CONCURRENCY = SCAN_CONFIG.contractPoConcurrency;
const LEGACY_REQUEST_DELAY_MS = Math.max(0, SCAN_CONFIG.contractPoRequestDelayMs);
const PIPELINE_ENABLED = SCAN_CONFIG.contractPoPipelineEnabled;
const LIST_CONCURRENCY = SCAN_CONFIG.contractPoListConcurrency;
const DETAIL_CONCURRENCY = SCAN_CONFIG.contractPoDetailConcurrency;
const LIST_REQUEST_DELAY_MS = Math.max(0, SCAN_CONFIG.contractPoListRequestDelayMs);
const DETAIL_REQUEST_DELAY_MS = Math.max(0, SCAN_CONFIG.contractPoDetailRequestDelayMs);
const SOURCE_MODE = SCAN_CONFIG.contractPoSourceMode;
const FORCE_REFRESH = SCAN_CONFIG.contractPoForceRefresh;
const MAX_ATTEMPTS = SCAN_CONFIG.contractPoMaxAttempts;
const COOLDOWN_MS = SCAN_CONFIG.contractPoCooldownMs;
const COOLDOWN_EVERY_FAILURES = SCAN_CONFIG.contractPoCooldownEveryFailures;
const ADAPTIVE_CONCURRENCY = SCAN_CONFIG.adaptiveConcurrency;
const ADAPTIVE_STABLE_SUCCESSES = SCAN_CONFIG.adaptiveStableSuccesses;
const ADAPTIVE_SHORT_COOLDOWN_MS = SCAN_CONFIG.adaptiveShortCooldownMs;
const CONFIGURED_SOURCE_FILE = ["filtered", "filtered-list-discovery"].includes(SOURCE_MODE)
  ? SOURCE_FILTERED_FILE
  : CONTRACT_SEARCH_CLEAN_FILE;

export function buildContractListPayload(record) {
  return {
    notifyNo: record?.notifyNo ?? null
  };
}

export function buildContractDetailPayload(contract) {
  return {
    id: contract?.id ?? null
  };
}

function listFileName(record) {
  return `${safeGroupFileName(record?.notifyNo)}.gz`;
}

function detailFileName(contract) {
  return `${safeGroupFileName(contract?.id ?? contract?.contractCode)}.gz`;
}

async function readGzipJson(filePath) {
  return JSON.parse(decodeResponse(await fs.readFile(filePath), "gzip").toString("utf-8"));
}

function createAsyncQueue() {
  const items = [];
  const waiters = [];
  let closed = false;

  return {
    push(item) {
      if (closed) {
        throw new Error("Cannot push to a closed queue.");
      }
      const waiter = waiters.shift();
      if (waiter) {
        waiter({ value: item, done: false });
        return;
      }
      items.push(item);
    },
    close() {
      closed = true;
      while (waiters.length > 0) {
        waiters.shift()({ value: undefined, done: true });
      }
    },
    async shift() {
      if (items.length > 0) {
        return { value: items.shift(), done: false };
      }
      if (closed) {
        return { value: undefined, done: true };
      }
      return new Promise((resolve) => waiters.push(resolve));
    }
  };
}

function createRequestGate(minTimeMs) {
  let lastLaunchAt = 0;
  let chain = Promise.resolve();
  const minTime = Math.max(0, minTimeMs);

  return async function waitForTurn() {
    const next = chain.then(async () => {
      const waitMs = Math.max(0, minTime - (Date.now() - lastLaunchAt));
      if (waitMs > 0) {
        await delay(waitMs);
      }
      lastLaunchAt = Date.now();
    });
    chain = next.catch(() => {});
    await next;
  };
}

function contractListUrl(runtime) {
  return buildEndpointWithRuntimeToken(CONTRACT_PO_ENDPOINT_URLS.list, runtime.token);
}

function contractDetailUrl(runtime) {
  return buildEndpointWithRuntimeToken(CONTRACT_PO_ENDPOINT_URLS.detail, runtime.token);
}

function errorSummary(error) {
  return {
    message: error.message,
    code: error.code ?? null,
    retryable: Boolean(error.retryable)
  };
}

function isLikelyHtmlBlock(error) {
  return (error instanceof SyntaxError && error.message.includes("Unexpected token '<'")) ||
    (error.code === "ENON_GZIP_RESPONSE" && String(error.responsePreview ?? "").trimStart().startsWith("<"));
}

function isCooldownSignal(error) {
  return isLikelyHtmlBlock(error) ||
    error.code === "ENON_GZIP_RESPONSE" ||
    error.statusCode === 429 ||
    ["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED"].includes(error.code);
}

function nextCooldownMs(state, maxCooldownMs) {
  const shortCooldownMs = Math.min(maxCooldownMs, ADAPTIVE_SHORT_COOLDOWN_MS);
  if (!state.cooldownLevel) {
    state.cooldownLevel = 1;
    return shortCooldownMs;
  }
  return maxCooldownMs;
}

async function applyCooldownIfNeeded(error, state, label, logger) {
  if (!isCooldownSignal(error)) {
    state.consecutiveCooldownSignals = 0;
    return;
  }

  state.consecutiveCooldownSignals += 1;
  if (state.consecutiveCooldownSignals < COOLDOWN_EVERY_FAILURES) {
    return;
  }

  const cooldownMs = nextCooldownMs(state, COOLDOWN_MS);
  await logger?.warn("contract po cooldown", {
    label,
    cooldownMs,
    consecutiveSignals: state.consecutiveCooldownSignals,
    error: errorSummary(error)
  });
  console.warn(`Contract PO cooling down for ${Math.round(cooldownMs / 1000)}s after ${state.consecutiveCooldownSignals} block/network signals...`);
  state.consecutiveCooldownSignals = 0;
  await delay(cooldownMs);
}

export async function requestJsonWithRetry({ url, payload, label, headers = {}, gzipFilePath = null, forceRefresh = false, logger = null, state }) {
  if (!gzipFilePath) {
    throw new Error(`${label} requires a gzip output file path.`);
  }

  if (!forceRefresh && gzipFilePath) {
    try {
      const json = await readGzipJson(gzipFilePath);
      return {
        json,
        filePath: gzipFilePath,
        skipped: true,
        bytes: 0,
        contentEncoding: "gzip"
      };
    } catch {
      // Existing file is missing or invalid; fetch it again.
    }
  }

  let attempt = 1;
  const body = JSON.stringify(payload);
  while (true) {
    try {
      const response = await requestGzipToFile(
        url,
        {
          method: "POST",
          headers: {
            ...headers,
            accept: "application/json, text/plain, */*",
            "accept-encoding": "gzip",
            "content-type": "application/json",
            "content-length": Buffer.byteLength(body)
          },
          timeoutMs: REQUEST_TIMEOUT_MS,
          flowKey: "contract-po"
        },
        body,
        gzipFilePath,
        label
      );
      const json = await readGzipJson(gzipFilePath);

      if (state) {
        state.consecutiveCooldownSignals = 0;
        state.cooldownLevel = 0;
      }
      return {
        json,
        filePath: gzipFilePath,
        skipped: false,
        bytes: response.bytes,
        contentEncoding: response.contentEncoding ?? response.headers["content-encoding"] ?? null
      };
    } catch (error) {
      if (state) {
        await applyCooldownIfNeeded(error, state, label, logger);
      }
      const retryable = error.retryable || ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(error.code);
      if (attempt >= MAX_ATTEMPTS || (!retryable && !isLikelyHtmlBlock(error))) {
        await logger?.error("contract po request failed", {
          label,
          attempts: attempt,
          error: errorSummary(error)
        });
        return {
          failed: true,
          attempts: attempt,
          error: errorSummary(error)
        };
      }
      await logger?.warn("contract po request retry", {
        label,
        attempt,
        retryInMs: RETRY_DELAY_MS,
        error: errorSummary(error)
      });
      console.warn(`${label} paused after attempt ${attempt}: ${error.message}. Retrying in ${Math.round(RETRY_DELAY_MS / 1000)}s...`);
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

async function loadBulkFilteredScopeRows(logger) {
  let rows;
  try {
    rows = await readRecordsFile(SOURCE_FILTERED_FILE);
  } catch (error) {
    throw new Error(
      `Contract PO flow requires bulk smart-search output at ${SOURCE_FILTERED_FILE}. Run npm run scan:gzip:bulk first. ${error.message}`
    );
  }

  if (!Array.isArray(rows)) {
    throw new Error(`Contract PO source file must be an array: ${SOURCE_FILTERED_FILE}`);
  }

  const normalizedRecords = normalizeContractPoSourceRecords(rows);
  const records = dedupeBy(
    normalizedRecords,
    (record) => `${record.notifyNo}:${record.id ?? record.bidNo ?? ""}`
  );
  const missingNotifyNo = rows.length - normalizedRecords.length;

  if (records.length === 0) {
    throw new Error(`Contract PO source file has no records with notifyNo: ${SOURCE_FILTERED_FILE}`);
  }

  await logger?.info("contract po source records loaded", {
    sourceFile: SOURCE_FILTERED_FILE,
    sourceRows: rows.length,
    usableRecords: normalizedRecords.length,
    uniqueRecords: records.length,
    missingNotifyNo
  });

  return {
    sourceFile: SOURCE_FILTERED_FILE,
    sourceRows: rows.length,
    usableRecords: normalizedRecords.length,
    uniqueRecords: records.length,
    missingNotifyNo,
    records
  };
}

async function loadContractPoSourceRecords(logger) {
  if (SOURCE_MODE === "filtered" || SOURCE_MODE === "filtered-list-discovery") {
    const scope = await loadBulkFilteredScopeRows(logger);
    return {
      ...scope,
      sourceMode: SOURCE_MODE,
      contractSearch: null,
      scope,
      listDiscovery: null,
      contractSearchCleanFile: null
    };
  }

  if (SOURCE_MODE !== "contract-search-filtered") {
    throw new Error(`Unsupported CONTRACT_PO_SOURCE_MODE=${SOURCE_MODE}. Use contract-search-filtered, filtered-list-discovery, or filtered.`);
  }

  let payload;
  try {
    payload = await readContractPoSourceFile();
  } catch (error) {
    throw new Error(
      `Contract PO flow requires contract source file at ${CONTRACT_SEARCH_CLEAN_FILE}. Run npm run scan:gzip:bulk first. ${error.message}`
    );
  }

  if (payload.sourceMode === "filtered-list-discovery" || SOURCE_MODE === "filtered-list-discovery") {
    const records = Array.isArray(payload.records)
      ? payload.records.filter((record) => record?.notifyNo && record?.listContract?.id)
      : [];
    if (records.length === 0) {
      throw new Error(`Contract PO list discovery source has no detail records: ${CONTRACT_SEARCH_CLEAN_FILE}`);
    }

    await logger?.info("contract po source records loaded from bulk list discovery", {
      sourceFile: CONTRACT_SEARCH_CLEAN_FILE,
      sourceMode: payload.sourceMode ?? SOURCE_MODE,
      sourceRows: payload.records?.length ?? 0,
      usableRecords: records.length,
      uniqueNotifyNo: new Set(records.map((record) => record.notifyNo)).size,
      listDiscovery: payload.stats ?? null
    });

    return {
      sourceMode: "filtered-list-discovery",
      sourceFile: CONTRACT_SEARCH_CLEAN_FILE,
      sourceRows: payload.records?.length ?? 0,
      usableRecords: records.length,
      uniqueRecords: new Set(records.map((record) => record.notifyNo)).size,
      missingNotifyNo: (payload.records?.length ?? 0) - records.length,
      records,
      scope: null,
      contractSearch: null,
      selected: null,
      listDiscovery: payload.stats ?? null,
      contractSearchCleanFile: CONTRACT_SEARCH_CLEAN_FILE
    };
  }

  const records = normalizeContractPoSourceRecords(payload.records);
  if (records.length === 0) {
    throw new Error(`Contract PO source file has no records with notifyNo: ${CONTRACT_SEARCH_CLEAN_FILE}`);
  }

  await logger?.info("contract po source records loaded from bulk contract-search", {
    sourceFile: CONTRACT_SEARCH_CLEAN_FILE,
    sourceMode: payload.sourceMode ?? SOURCE_MODE,
    sourceRows: payload.records.length,
    usableRecords: records.length,
    uniqueNotifyNo: new Set(records.map((record) => record.notifyNo)).size,
    selected: payload.stats ?? null,
    contractSearch: payload.contractSearch ?? null
  });

  return {
    sourceMode: SOURCE_MODE,
    sourceFile: CONTRACT_SEARCH_CLEAN_FILE,
    sourceRows: payload.records.length,
    usableRecords: records.length,
    uniqueRecords: new Set(records.map((record) => record.notifyNo)).size,
    missingNotifyNo: payload.records.length - records.length,
    records,
    scope: null,
    contractSearch: payload.contractSearch ?? null,
    selected: payload.stats ?? null,
    contractSearchCleanFile: CONTRACT_SEARCH_CLEAN_FILE
  };
}

async function fetchContractListsIntoQueue({
  runtime,
  searchRecords,
  logger,
  detailQueue,
  seenContractIds,
  listRawWriter,
  listCleanWriter,
  listCounters,
  detailCounters
}) {
  await fs.mkdir(LIST_GZIP_DIR, { recursive: true });
  const byNotifyNo = groupSourceRecordsByNotifyNo(searchRecords);
  const notifyInputs = Array.from(byNotifyNo.keys()).map((notifyNo) => ({
    notifyNo,
    sourceRecords: byNotifyNo.get(notifyNo)
  }));
  const state = { consecutiveCooldownSignals: 0, cooldownLevel: 0 };
  const runConcurrent = ADAPTIVE_CONCURRENCY ? runWithAdaptiveConcurrency : runWithConcurrency;
  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: "contract-po-list",
    chunkSize: 25
  });
  listCounters.notifyNos = notifyInputs.length;

  try {
    await runConcurrent(notifyInputs, LIST_CONCURRENCY, async (input, index) => {
      const filePath = join(LIST_GZIP_DIR, listFileName(input));
      const result = await requestJsonWithRetry({
        url: contractListUrl(runtime),
        payload: buildContractListPayload(input),
        label: `contract-list-${input.notifyNo}`,
        headers: runtime.headers,
        gzipFilePath: filePath,
        forceRefresh: FORCE_REFRESH,
        logger,
        state
      });
      if ((index + 1) % 25 === 0 || index + 1 === notifyInputs.length) {
        console.log(`Fetched contract list ${index + 1}/${notifyInputs.length}`);
      }
      if (result.failed) {
        listCounters.failed += 1;
        const failedRow = {
          notifyNo: input.notifyNo,
          failed: true,
          error: result.error,
          contracts: []
        };
        await listRawWriter.append(failedRow);
        await listCleanWriter.append(failedRow);
        return;
      }

      if (!result.skipped) {
        await gzipChunkLogger.add({
          id: input.notifyNo,
          notifyNo: input.notifyNo,
          filePath: result.filePath,
          bytes: result.bytes,
          source: "contract-po-list"
        });
      }

      const contracts = Array.isArray(result.json) ? result.json : [];
      const contractSummaries = contracts.map(pickContractSummary);
      listCounters.fetched += result.skipped ? 0 : 1;
      listCounters.skipped += result.skipped ? 1 : 0;
      listCounters.emptyLists += contracts.length === 0 ? 1 : 0;
      listCounters.contractsFound += contracts.length;

      for (const contract of contractSummaries) {
        if (!contract?.id || seenContractIds.has(contract.id)) {
          continue;
        }
        seenContractIds.add(contract.id);
        detailCounters.records += 1;
        detailQueue.push({
          notifyNo: input.notifyNo,
          sourceRecords: input.sourceRecords.map(pickContractSearchFields),
          listContract: contract
        });
      }

      const rawRow = {
        notifyNo: input.notifyNo,
        sourceRecords: input.sourceRecords.map(pickContractSearchFields),
        filePath: result.filePath,
        skipped: result.skipped,
        contracts
      };
      const cleanRow = normalizeContractPoListRows([rawRow])[0];

      await listRawWriter.append(rawRow);
      await listCleanWriter.append(cleanRow);
    }, {
      minTime: LIST_REQUEST_DELAY_MS,
      initialConcurrency: Math.max(1, LIST_CONCURRENCY - 1),
      stableSuccesses: ADAPTIVE_STABLE_SUCCESSES,
      shortCooldownMs: ADAPTIVE_SHORT_COOLDOWN_MS,
      isFailureResult: (result) => Boolean(result?.failed),
      onAdjustment: (event) => {
        console.log(`Adaptive contract list: ${event.type} concurrency ${event.previousConcurrency}->${event.concurrency}`);
      }
    });
    await gzipChunkLogger.flush("contract-po-list-complete");
    return { counters: listCounters };
  } catch (error) {
    await gzipChunkLogger.flush("contract-po-list-failed");
    throw error;
  }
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

export async function fetchContractPoTask(runtime, record, {
  logger = null,
  forceRefresh = FORCE_REFRESH,
  state = { consecutiveCooldownSignals: 0, cooldownLevel: 0 }
} = {}) {
  await fs.mkdir(LIST_GZIP_DIR, { recursive: true });
  await fs.mkdir(DETAIL_GZIP_DIR, { recursive: true });

  const input = {
    notifyNo: record?.notifyNo,
    sourceRecords: [pickContractSearchFields(record)]
  };
  if (!input.notifyNo) {
    return {
      notifyNo: null,
      failed: true,
      error: { message: "Missing notifyNo for Contract PO task." }
    };
  }

  const listResult = await requestJsonWithRetry({
    url: contractListUrl(runtime),
    payload: buildContractListPayload(input),
    label: `contract-list-${input.notifyNo}`,
    headers: runtime.headers,
    gzipFilePath: join(LIST_GZIP_DIR, listFileName(input)),
    forceRefresh,
    logger,
    state
  });
  if (listResult.failed) {
    return {
      notifyNo: input.notifyNo,
      failed: true,
      stage: "list",
      error: listResult.error
    };
  }

  const contracts = Array.isArray(listResult.json) ? listResult.json : [];
  const detailResults = [];
  for (const contract of contracts.map(pickContractSummary)) {
    if (!contract?.id) {
      continue;
    }
    const detailResult = await requestJsonWithRetry({
      url: contractDetailUrl(runtime),
      payload: buildContractDetailPayload(contract),
      label: `contract-detail-${contract.id}`,
      headers: runtime.headers,
      gzipFilePath: join(DETAIL_GZIP_DIR, detailFileName(contract)),
      forceRefresh,
      logger,
      state
    });
    detailResults.push({
      contractId: contract.id,
      failed: Boolean(detailResult.failed),
      skipped: Boolean(detailResult.skipped),
      filePath: detailResult.filePath ?? null,
      bytes: detailResult.bytes ?? 0,
      error: detailResult.error ?? null
    });
  }

  return {
    notifyNo: input.notifyNo,
    listSkipped: Boolean(listResult.skipped),
    listFilePath: listResult.filePath,
    contractsFound: contracts.length,
    detailFetched: detailResults.filter((item) => !item.failed && !item.skipped).length,
    detailSkipped: detailResults.filter((item) => item.skipped).length,
    detailFailures: detailResults.filter((item) => item.failed).length,
    detailResults
  };
}

async function runContractDetailWorkers({
  runtime,
  detailQueue,
  logger,
  detailRawWriter,
  detailCleanWriter,
  detailCounters
}) {
  await fs.mkdir(DETAIL_GZIP_DIR, { recursive: true });
  const state = { consecutiveCooldownSignals: 0, cooldownLevel: 0 };
  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: "contract-po-detail",
    chunkSize: 25
  });
  const waitForDetailTurn = createRequestGate(DETAIL_REQUEST_DELAY_MS);

  async function processDetail(input, workerIndex) {
    await waitForDetailTurn();
    const contract = input.listContract;
    const filePath = join(DETAIL_GZIP_DIR, detailFileName(contract));
    const result = await requestJsonWithRetry({
      url: contractDetailUrl(runtime),
      payload: buildContractDetailPayload(contract),
      label: `contract-detail-${contract?.id ?? workerIndex + 1}`,
      headers: runtime.headers,
      gzipFilePath: filePath,
      forceRefresh: FORCE_REFRESH,
      logger,
      state
    });

    if (result.failed) {
      detailCounters.failed += 1;
      const failedRow = {
        ...input,
        failed: true,
        error: result.error,
        detail: null
      };
      await detailRawWriter.append(failedRow);
      await detailCleanWriter.append(failedRow);
      return;
    }

    if (!result.skipped) {
      await gzipChunkLogger.add({
        id: contract?.id ?? contract?.contractCode ?? workerIndex,
        contractId: contract?.id ?? null,
        filePath: result.filePath,
        bytes: result.bytes,
        source: "contract-po-detail"
      });
    }

    detailCounters.fetched += result.skipped ? 0 : 1;
    detailCounters.skipped += result.skipped ? 1 : 0;
    const rawRow = {
      ...input,
      filePath: result.filePath,
      skipped: result.skipped,
      bytes: result.bytes,
      detail: result.json
    };
    const cleanRow = buildContractPoExtractedRow({
      detail: result.json,
      listEntry: input,
      filePath: result.filePath,
      skipped: result.skipped,
      bytes: result.bytes
    });
    await detailRawWriter.append(rawRow);
    await detailCleanWriter.append(cleanRow);

    const processed = detailCounters.fetched + detailCounters.skipped + detailCounters.failed;
    if (processed % 25 === 0) {
      console.log(`Fetched contract detail ${processed}/${detailCounters.records}`);
    }
  }

  async function worker(workerIndex) {
    while (true) {
      const next = await detailQueue.shift();
      if (next.done) {
        return;
      }
      await processDetail(next.value, workerIndex);
    }
  }

  try {
    const workerCount = Math.max(1, DETAIL_CONCURRENCY);
    await Promise.all(
      Array.from({ length: workerCount }, (_, index) => worker(index))
    );
    await gzipChunkLogger.flush("contract-po-detail-complete");
    return { counters: detailCounters };
  } catch (error) {
    await gzipChunkLogger.flush("contract-po-detail-failed");
    throw error;
  }
}

async function fetchContractPoPipeline(runtime, sourceRecords, logger) {
  await fs.mkdir(LIST_GZIP_DIR, { recursive: true });
  await fs.mkdir(DETAIL_GZIP_DIR, { recursive: true });
  await fs.rm(LIST_RAW_DIR, { recursive: true, force: true });
  await fs.rm(LIST_CLEAN_DIR, { recursive: true, force: true });
  await fs.rm(DETAIL_RAW_DIR, { recursive: true, force: true });
  await fs.rm(DETAIL_CLEAN_DIR, { recursive: true, force: true });
  await fs.mkdir(LIST_RAW_DIR, { recursive: true });
  await fs.mkdir(LIST_CLEAN_DIR, { recursive: true });
  await fs.mkdir(DETAIL_RAW_DIR, { recursive: true });
  await fs.mkdir(DETAIL_CLEAN_DIR, { recursive: true });

  const detailQueue = createAsyncQueue();
  const seenContractIds = new Set();
  const listCounters = {
    notifyNos: 0,
    fetched: 0,
    skipped: 0,
    failed: 0,
    emptyLists: 0,
    contractsFound: 0
  };
  const detailCounters = {
    records: 0,
    fetched: 0,
    skipped: 0,
    failed: 0
  };

  let listRawWriter;
  let listCleanWriter;
  let detailRawWriter;
  let detailCleanWriter;
  try {
    listRawWriter = await createNdjsonWriter(LIST_RAW_FILE);
    listCleanWriter = await createNdjsonWriter(LIST_CLEAN_FILE);
    detailRawWriter = await createNdjsonWriter(DETAIL_RAW_FILE);
    detailCleanWriter = await createNdjsonWriter(DETAIL_CLEAN_FILE);

    let detailError = null;
    const detailPromise = runContractDetailWorkers({
      runtime,
      detailQueue,
      logger,
      detailRawWriter,
      detailCleanWriter,
      detailCounters
    }).catch((error) => {
      detailError = error;
    });

    let listError = null;
    try {
      await fetchContractListsIntoQueue({
        runtime,
        searchRecords: sourceRecords,
        logger,
        detailQueue,
        seenContractIds,
        listRawWriter,
        listCleanWriter,
        listCounters,
        detailCounters
      });
    } catch (error) {
      listError = error;
    } finally {
      detailQueue.close();
    }

    await detailPromise;
    if (listError) {
      throw listError;
    }
    if (detailError) {
      throw detailError;
    }

    const listOutput = {
      raw: await listRawWriter.finish(),
      clean: await listCleanWriter.finish()
    };
    const detailOutput = {
      raw: await detailRawWriter.finish(),
      clean: await detailCleanWriter.finish()
    };

    return {
      listResults: { counters: listCounters, output: listOutput },
      detailResults: { counters: detailCounters, output: detailOutput }
    };
  } catch (error) {
    detailQueue.close();
    await listRawWriter?.abort();
    await listCleanWriter?.abort();
    await detailRawWriter?.abort();
    await detailCleanWriter?.abort();
    throw error;
  }
}

async function fetchContractPoDetailOnly(runtime, source, logger) {
  await fs.mkdir(DETAIL_GZIP_DIR, { recursive: true });
  await fs.rm(DETAIL_RAW_DIR, { recursive: true, force: true });
  await fs.rm(DETAIL_CLEAN_DIR, { recursive: true, force: true });
  await fs.mkdir(DETAIL_RAW_DIR, { recursive: true });
  await fs.mkdir(DETAIL_CLEAN_DIR, { recursive: true });

  const detailQueue = createAsyncQueue();
  const seenContractIds = new Set();
  const detailCounters = {
    records: 0,
    fetched: 0,
    skipped: 0,
    failed: 0
  };

  for (const record of source.records) {
    const id = record?.listContract?.id;
    if (!id || seenContractIds.has(id)) {
      continue;
    }
    seenContractIds.add(id);
    detailCounters.records += 1;
    detailQueue.push(record);
  }
  detailQueue.close();

  let detailRawWriter;
  let detailCleanWriter;
  try {
    detailRawWriter = await createNdjsonWriter(DETAIL_RAW_FILE);
    detailCleanWriter = await createNdjsonWriter(DETAIL_CLEAN_FILE);
    const detailResults = await runContractDetailWorkers({
      runtime,
      detailQueue,
      logger,
      detailRawWriter,
      detailCleanWriter,
      detailCounters
    });
    const detailOutput = {
      raw: await detailRawWriter.finish(),
      clean: await detailCleanWriter.finish()
    };
    const listStats = source.listDiscovery ?? {};

    return {
      listResults: {
        counters: {
          notifyNos: listStats.notifyNos ?? source.uniqueRecords,
          fetched: listStats.listFetched ?? 0,
          skipped: listStats.listSkipped ?? 0,
          failed: listStats.listFailures ?? 0,
          emptyLists: listStats.emptyLists ?? null,
          contractsFound: listStats.contractsFound ?? detailCounters.records
        },
        output: {
          raw: null,
          clean: null
        }
      },
      detailResults: {
        counters: detailResults.counters,
        output: detailOutput
      }
    };
  } catch (error) {
    await detailRawWriter?.abort();
    await detailCleanWriter?.abort();
    throw error;
  }
}

export async function fetchHoSoGzip() {
  const logger = await createJobLogFile("contract-po-gzip", FLOW_LOG_CONTEXTS.contractPoGzip);
  const startedAt = logger.startedAt;
  try {
  const runtime = await readOrCreateRuntimeToken();
  await fs.mkdir(OUTPUT_PATHS.contractPoDir, { recursive: true });

  await logger.info("contract po job started", {
    sourceFile: CONFIGURED_SOURCE_FILE,
    filteredScopeFile: SOURCE_FILTERED_FILE,
    pipelineEnabled: PIPELINE_ENABLED,
    legacyConcurrency: LEGACY_CONCURRENCY,
    legacyRequestDelayMs: LEGACY_REQUEST_DELAY_MS,
    sourceMode: SOURCE_MODE,
    listConcurrency: LIST_CONCURRENCY,
    detailConcurrency: DETAIL_CONCURRENCY,
    listRequestDelayMs: LIST_REQUEST_DELAY_MS,
    detailRequestDelayMs: DETAIL_REQUEST_DELAY_MS,
    forceRefresh: FORCE_REFRESH,
    endpoints: CONTRACT_PO_ENDPOINT_URLS
  });
  if (!PIPELINE_ENABLED) {
    throw new Error("Contract PO pipeline mode is required. Set CONTRACT_PO_PIPELINE_ENABLED=true.");
  }
  console.log(`Fetching Contract PO pipeline sourceMode=${SOURCE_MODE}, source=${CONFIGURED_SOURCE_FILE}, listConcurrency=${LIST_CONCURRENCY}, detailConcurrency=${DETAIL_CONCURRENCY}`);

  const source = await loadContractPoSourceRecords(logger);
  const { listResults, detailResults } = await fetchContractPoPipeline(runtime, source.records, logger);
  const speed = durationSummary(startedAt);
  const manifest = {
    generatedAt: speed.finishedAt,
    mode: source.sourceMode === "filtered-list-discovery"
      ? "contract-po-filtered-list-discovery-pipeline-download-raw-extract-and-clean"
      : "contract-po-contract-search-filtered-pipeline-download-raw-extract-and-clean",
    config: {
      pipelineEnabled: PIPELINE_ENABLED,
      legacyConcurrency: LEGACY_CONCURRENCY,
      legacyRequestDelayMs: LEGACY_REQUEST_DELAY_MS,
      sourceMode: SOURCE_MODE,
      listConcurrency: LIST_CONCURRENCY,
      detailConcurrency: DETAIL_CONCURRENCY,
      listRequestDelayMs: LIST_REQUEST_DELAY_MS,
      detailRequestDelayMs: DETAIL_REQUEST_DELAY_MS,
      forceRefresh: FORCE_REFRESH
    },
    paths: {
      sourceFile: source.sourceFile ?? CONFIGURED_SOURCE_FILE,
      filteredScopeFile: SOURCE_FILTERED_FILE,
      contractSearchGzipDir: SEARCH_GZIP_DIR,
      contractSearchRawDir: SEARCH_RAW_DIR,
      contractSearchCleanFile: source.contractSearchCleanFile ?? null,
      listGzipDir: LIST_GZIP_DIR,
      listRawFile: LIST_RAW_FILE,
      listCleanFile: LIST_CLEAN_FILE,
      detailGzipDir: DETAIL_GZIP_DIR,
      detailRawFile: DETAIL_RAW_FILE,
      detailCleanFile: DETAIL_CLEAN_FILE
    },
    totals: {
      sourceRows: source.sourceRows,
      sourceRecords: source.usableRecords,
      uniqueSourceRecords: source.uniqueRecords,
      sourceMissingNotifyNo: source.missingNotifyNo,
      contractSearchPagesFetched: source.contractSearch?.pagesFetched ?? source.contractSearch?.stats?.pagesFetched ?? null,
      contractSearchPageFailures: source.contractSearch?.pageFailures ?? source.contractSearch?.stats?.pageFailures ?? null,
      contractSearchRecords: source.contractSearch?.records ?? source.contractSearch?.stats?.records ?? null,
      contractSearchMatchedRecords: source.selected?.matchedContractSearchRecords ?? null,
      contractSearchMatchedNotifyNo: source.selected?.matchedNotifyNo ?? null,
      contractSearchOutOfScopeRecords: source.selected?.outOfScopeContractRecords ?? null,
      listDiscoveryEmptyLists: source.listDiscovery?.emptyLists ?? listResults.counters.emptyLists ?? null,
      notifyNos: listResults.counters.notifyNos,
      listFetched: listResults.counters.fetched,
      listSkipped: listResults.counters.skipped,
      listFailures: listResults.counters.failed,
      contractsFound: listResults.counters.contractsFound,
      detailRecords: detailResults.counters.records,
      detailFetched: detailResults.counters.fetched,
      detailSkipped: detailResults.counters.skipped,
      detailFailures: detailResults.counters.failed
    },
    speed
  };
  await writeJson(MANIFEST_FILE, manifest);
  await logger.info("contract po job finished", manifest);
  const summary = {
    logFile: logger.filePath,
    manifestFile: MANIFEST_FILE,
    ...manifest
  };
  await writeJobResult(logger, "success", summary);
  return summary;
  } catch (error) {
    const speed = durationSummary(startedAt);
    await logger.error("contract po job failed", {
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
  fetchHoSoGzip()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      console.error(`Contract PO gzip failed: ${error.message}`);
      process.exitCode = 1;
    });
}
