import fs from "fs/promises";
import { join } from "path";
import { fileURLToPath } from "url";
import { DETAIL_ENDPOINT_URLS, OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { fetchContractorResultGzipByGroups } from "./detailContractorResultFetcher.js";
import {
  createGzipChunkLogger,
  createJobLogFile,
  durationSummary,
  writeJobResult
} from "../logging/jobLogFile.js";
import {
  getDetailApiGroup,
  getDetailApiGroupKey,
  getDetailEndpointKey,
  getEnabledDetailApiGroups,
  normalizeBidForm
} from "./detailApiGroups.js";
import { groupConcurrencyLimit } from "./groupConcurrencyPlanner.js";
import {
  assertGzipResponse,
  buildEndpointWithRuntimeToken,
  decodeResponse,
  delay,
  getRecordKey,
  isRetryableStatus,
  readRecordsFile,
  readOrCreateRuntimeToken,
  requestBuffer,
  runWithAdaptiveConcurrency,
  runWithConcurrency,
  safeGroupFileName,
  writeFileAtomic,
  createOrderedNdjsonWriter
} from "./gzipSupport.js";

const DETAIL_GZIP_DIR = OUTPUT_PATHS.detailGzipDir;
const DETAIL_RAW_DIR = OUTPUT_PATHS.detailRawDir;
const DETAIL_RAW_MANIFEST_FILE = join(DETAIL_RAW_DIR, "manifest.json");
const BY_BIDFORM_DIR = OUTPUT_PATHS.byBidFormDir;

const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const DETAIL_FORCE_REFRESH = SCAN_CONFIG.detailForceRefresh;
const DETAIL_REQUEST_DELAY_MS = Math.max(0, SCAN_CONFIG.detailRequestDelayMs);
const DETAIL_GROUP_PARALLELISM = SCAN_CONFIG.detailGroupParallelism;
const DETAIL_CONCURRENCY_PER_GROUP = SCAN_CONFIG.detailConcurrencyPerGroup;
const DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY = SCAN_CONFIG.detailRedistributeIdleGroupConcurrency;
const DETAIL_REDISTRIBUTE_TARGET_GROUP = "ttc-ldt";
const DETAIL_MAX_ATTEMPTS = SCAN_CONFIG.detailMaxAttempts;
const DETAIL_COOLDOWN_MS = SCAN_CONFIG.detailCooldownMs;
const DETAIL_COOLDOWN_EVERY_FAILURES = SCAN_CONFIG.detailCooldownEveryFailures;
const DETAIL_EXTRACT_RAW_ENABLED = SCAN_CONFIG.detailExtractRawEnabled;
const ADAPTIVE_CONCURRENCY = SCAN_CONFIG.adaptiveConcurrency;
const ADAPTIVE_STABLE_SUCCESSES = SCAN_CONFIG.adaptiveStableSuccesses;
const ADAPTIVE_SHORT_COOLDOWN_MS = SCAN_CONFIG.adaptiveShortCooldownMs;
const DETAIL_ENABLED_BID_FORMS = SCAN_CONFIG.detailEnabledBidForms
  .map(normalizeBidForm)
  .filter(Boolean);

function parseDetailJson(buffer, contentEncoding = "gzip") {
  return JSON.parse(decodeResponse(buffer, contentEncoding).toString("utf-8"));
}

async function readDetailJsonFromGzip(filePath) {
  return parseDetailJson(await fs.readFile(filePath), "gzip");
}

function buildDetailEndpoint(record, runtime) {
  const endpointKey = getDetailEndpointKey(record?.bidForm);
  if (!endpointKey) {
    return null;
  }

  return buildEndpointWithRuntimeToken(DETAIL_ENDPOINT_URLS[endpointKey], runtime.token);
}

export function buildDetailPayload(record) {
  return {
    id: record?.id ?? null,
    notifyId: record?.notifyId ?? null,
    notifyNo: record?.notifyNo ?? null,
    bidForm: record?.bidForm ?? null
  };
}

export function detailFileName(record, index) {
  const key = getRecordKey(record) || record?.notifyNo || String(index + 1);
  return `${safeGroupFileName(key)}.gz`;
}

function detailGroupDir(record) {
  const groupKey = getDetailApiGroupKey(record?.bidForm);
  const group = getDetailApiGroup(groupKey);
  if (!group) {
    throw new Error(`Unsupported bidForm ${record?.bidForm ?? "UNKNOWN"}.`);
  }
  return join(DETAIL_GZIP_DIR, group.label);
}

async function isValidDetailGzip(filePath) {
  try {
    await readDetailJsonFromGzip(filePath);
    return true;
  } catch {
    return false;
  }
}

async function fetchDetailGzipOnce(runtime, record, index) {
  const endpoint = buildDetailEndpoint(record, runtime);
  if (!endpoint) {
    throw new Error(`Unsupported bidForm ${record?.bidForm ?? "UNKNOWN"}.`);
  }

  const body = JSON.stringify(buildDetailPayload(record));
  const response = await requestBuffer(
    endpoint,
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
      flowKey: "detail"
    },
    body
  );

  if (response.statusCode < 200 || response.statusCode >= 300) {
    if (isRetryableStatus(response.statusCode)) {
      const error = new Error(`Detail ${record?.notifyNo ?? getRecordKey(record) ?? index} retryable status ${response.statusCode}.`);
      error.retryable = true;
      throw error;
    }

    throw new Error(`Detail ${record?.notifyNo ?? getRecordKey(record) ?? index} failed with status ${response.statusCode}.`);
  }

  assertGzipResponse(response, `Detail ${record?.notifyNo ?? getRecordKey(record) ?? index}`);
  const decodedBuffer = response.decodedBuffer ?? decodeResponse(response.buffer, response.headers["content-encoding"]);
  const detailJson = JSON.parse(decodedBuffer.toString("utf-8"));

  const outputDir = detailGroupDir(record);
  await fs.mkdir(outputDir, { recursive: true });
  const filePath = join(outputDir, detailFileName(record, index));
  await writeFileAtomic(filePath, response.buffer);

  return {
    bidForm: record?.bidForm ?? null,
    recordKey: getRecordKey(record),
    notifyNo: record?.notifyNo ?? null,
    filePath,
    statusCode: response.statusCode,
    contentEncoding: response.headers["content-encoding"] ?? null,
    bytes: response.buffer.length,
    detailJson
  };
}

function detailRecordLabel(record, index) {
  return record?.notifyNo ?? getRecordKey(record) ?? index;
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

function failureResult(record, index, error, attempt) {
  return {
    bidForm: record?.bidForm ?? null,
    recordKey: getRecordKey(record),
    notifyNo: record?.notifyNo ?? null,
    failed: true,
    attempts: attempt,
    error: errorSummary(error)
  };
}

async function applyCooldownIfNeeded(error, state, record, index, logger) {
  if (!isCooldownSignal(error)) {
    state.consecutiveCooldownSignals = 0;
    return false;
  }

  state.consecutiveCooldownSignals += 1;
  if (state.consecutiveCooldownSignals < DETAIL_COOLDOWN_EVERY_FAILURES) {
    return false;
  }

  const cooldownMs = nextCooldownMs(state, DETAIL_COOLDOWN_MS);
  await logger?.warn("detail group cooldown", {
    group: state.groupLabel,
    record: detailRecordLabel(record, index),
    cooldownMs,
    consecutiveSignals: state.consecutiveCooldownSignals,
    reason: isLikelyHtmlBlock(error) ? "html-block" : "network",
    error: errorSummary(error)
  });
  console.warn(
    `Group ${state.groupLabel} cooling down for ${Math.round(cooldownMs / 1000)}s after ${state.consecutiveCooldownSignals} block/network signals...`
  );
  state.consecutiveCooldownSignals = 0;
  await delay(cooldownMs);
  return true;
}

export async function fetchDetailGzipWithResume(runtime, record, index, {
  forceRefresh = false,
  logger = null,
  groupState = null,
  includeDetailJson = true
} = {}) {
  const filePath = join(detailGroupDir(record), detailFileName(record, index));
  if (!forceRefresh && !includeDetailJson) {
    try {
      await fs.access(filePath);
      return {
        bidForm: record?.bidForm ?? null,
        recordKey: getRecordKey(record),
        notifyNo: record?.notifyNo ?? null,
        filePath,
        skipped: true,
        detailJson: undefined
      };
    } catch {
      // File is missing; fetch it below.
    }
  }

  if (!forceRefresh && await isValidDetailGzip(filePath)) {
    return {
      bidForm: record?.bidForm ?? null,
      recordKey: getRecordKey(record),
      notifyNo: record?.notifyNo ?? null,
      filePath,
      skipped: true,
      detailJson: includeDetailJson ? await readDetailJsonFromGzip(filePath) : undefined
    };
  }

  let attempt = 1;
  while (true) {
    try {
      const result = await fetchDetailGzipOnce(runtime, record, index);
      if (groupState) {
        groupState.consecutiveCooldownSignals = 0;
        groupState.cooldownLevel = 0;
      }
      return result;
    } catch (error) {
      const retryable = error.retryable || ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(error.code);
      if (groupState) {
        await applyCooldownIfNeeded(error, groupState, record, index, logger);
      }

      if (attempt >= DETAIL_MAX_ATTEMPTS) {
        await logger?.error("detail record failed after max attempts", {
          record: detailRecordLabel(record, index),
          attempts: attempt,
          error: errorSummary(error)
        });
        return failureResult(record, index, error, attempt);
      }

      if (!retryable && !isLikelyHtmlBlock(error)) {
        await logger?.error("detail record failed with non-retryable error", {
          record: detailRecordLabel(record, index),
          attempts: attempt,
          error: errorSummary(error)
        });
        return failureResult(record, index, error, attempt);
      }

      console.warn(
        `Detail ${detailRecordLabel(record, index)} paused after attempt ${attempt}: ${error.message}. Retrying in ${Math.round(RETRY_DELAY_MS / 1000)}s...`
      );
      await logger?.warn("detail record retry", {
        record: detailRecordLabel(record, index),
        attempt,
        retryInMs: RETRY_DELAY_MS,
        error: errorSummary(error)
      });
      attempt += 1;
      await delay(RETRY_DELAY_MS);
    }
  }
}

export { buildEndpointWithRuntimeToken, getDetailEndpointKey };

export async function fetchDetailTask(runtime, record, {
  index = 0,
  forceRefresh = DETAIL_FORCE_REFRESH,
  logger = null,
  groupState = null,
  includeDetailJson = false
} = {}) {
  return fetchDetailGzipWithResume(runtime, record, index, {
    forceRefresh,
    logger,
    groupState,
    includeDetailJson
  });
}

async function readDetailApiGroupRecords(group) {
  const filePath = join(BY_BIDFORM_DIR, group.fileName);
  try {
    const records = await readRecordsFile(filePath);
    if (!Array.isArray(records)) {
      throw new Error(`${filePath} must contain an array.`);
    }
    return records.filter((record) => group.bidForms.includes(normalizeBidForm(record?.bidForm)));
  } catch (error) {
    if (error.code === "ENOENT") {
      console.warn(`Skipped ${group.label}: missing ${filePath}. Run scan:gzip:bulk first if this group is expected.`);
      return [];
    }
    throw error;
  }
}

export async function readEnabledDetailApiGroups() {
  const groups = getEnabledDetailApiGroups(DETAIL_ENABLED_BID_FORMS);
  const groupsWithRecords = [];

  for (const group of groups) {
    const groupRecords = await readDetailApiGroupRecords(group);
    groupsWithRecords.push({
      ...group,
      records: groupRecords
    });
  }

  return groupsWithRecords;
}

async function filterMissingDetailGzipRecords(group) {
  if (DETAIL_EXTRACT_RAW_ENABLED || DETAIL_FORCE_REFRESH) {
    return group;
  }

  const missingRecords = [];
  for (const [index, record] of group.records.entries()) {
    const filePath = join(detailGroupDir(record), detailFileName(record, index));
    try {
      await fs.access(filePath);
    } catch {
      missingRecords.push(record);
    }
  }

  return {
    ...group,
    originalRecordCount: group.records.length,
    skippedExistingGzip: group.records.length - missingRecords.length,
    records: missingRecords
  };
}

async function prepareDetailGroupsForRun(groups) {
  const preparedGroups = [];
  for (const group of groups) {
    preparedGroups.push(await filterMissingDetailGzipRecords(group));
  }
  return preparedGroups.filter((group) => group.records.length > 0 || DETAIL_EXTRACT_RAW_ENABLED);
}

function summarizeDetailResults(results) {
  const byBidForm = new Map();
  for (const result of results) {
    const bidForm = result.bidForm ?? "UNKNOWN";
    const current = byBidForm.get(bidForm) ?? {
      bidForm,
      rows: 0,
      fetched: 0,
      skipped: 0
    };
    current.rows += 1;
    if (result.failed) {
      current.failed = (current.failed ?? 0) + 1;
    } else if (result.skipped) {
      current.skipped += 1;
    } else {
      current.fetched += 1;
    }
    byBidForm.set(bidForm, current);
  }

  return Array.from(byBidForm.values()).sort((left, right) => left.bidForm.localeCompare(right.bidForm));
}

function summarizeGroupCounters(results) {
  return {
    rows: results.length,
    fetched: results.filter((result) => !result.skipped && !result.failed).length,
    skipped: results.filter((result) => result.skipped).length,
    failed: results.filter((result) => result.failed).length
  };
}

function collectFailures(results) {
  return results
    .filter((result) => result.failed)
    .map((result) => ({
      bidForm: result.bidForm,
      recordKey: result.recordKey,
      notifyNo: result.notifyNo,
      attempts: result.attempts,
      error: result.error
    }));
}

function summarizeDetailGroups(groups) {
  return groups.map((group) => ({
    groupKey: group.groupKey,
    label: group.label,
    fileName: group.fileName,
    endpointKey: group.endpointKey,
    bidForms: group.bidForms,
    records: group.records.length
  }));
}

export function detailGroupConcurrencyLimit({
  groupLabel,
  baseConcurrency,
  totalConcurrency,
  finishedGroupCount,
  redistributionEnabled,
  targetGroupLabel = DETAIL_REDISTRIBUTE_TARGET_GROUP
}) {
  return groupConcurrencyLimit({
    groupLabel,
    baseConcurrency,
    totalConcurrency,
    finishedGroupCount,
    redistributionEnabled,
    targetGroupLabel
  });
}

async function createDetailExtractWriter(group) {
  await fs.mkdir(DETAIL_RAW_DIR, { recursive: true });
  const outputFile = join(DETAIL_RAW_DIR, group.fileName);
  const writer = await createOrderedNdjsonWriter(outputFile);

  return {
    outputFile,
    tempFile: `${outputFile}.tmp`,
    append(index, row) {
      return writer.append(index, row);
    },
    async finish() {
      return writer.finish(group.label);
    },
    async abort() {
      await writer.abort();
    }
  };
}

async function fetchDetailGroup(runtime, group, logger) {
  const groupStartedAt = new Date();
  const extractWriter = DETAIL_EXTRACT_RAW_ENABLED ? await createDetailExtractWriter(group) : null;
  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: `detail-${group.label}`,
    chunkSize: 25
  });
  const groupState = {
    groupLabel: group.label,
    consecutiveCooldownSignals: 0,
    cooldownLevel: 0
  };
  const runConcurrent = ADAPTIVE_CONCURRENCY ? runWithAdaptiveConcurrency : runWithConcurrency;
  console.log(
    `Fetching group ${group.label}: records=${group.records.length}, concurrency=${DETAIL_CONCURRENCY_PER_GROUP}, requestDelayMs=${DETAIL_REQUEST_DELAY_MS}, adaptive=${ADAPTIVE_CONCURRENCY}`
  );
  await logger.info("detail group started", {
    group: group.label,
    records: group.records.length,
    concurrency: DETAIL_CONCURRENCY_PER_GROUP,
    requestDelayMs: DETAIL_REQUEST_DELAY_MS,
    adaptiveConcurrency: ADAPTIVE_CONCURRENCY
  });

  let results;
  try {
    results = await runConcurrent(group.records, DETAIL_CONCURRENCY_PER_GROUP, async (record, index) => {
      const result = await fetchDetailGzipWithResume(runtime, record, index, {
        forceRefresh: DETAIL_FORCE_REFRESH,
        logger,
        groupState,
        includeDetailJson: Boolean(extractWriter)
      });
      if (!result.failed && extractWriter) {
        await extractWriter.append(index, result.detailJson);
      }
      if (!result.failed && !result.skipped) {
        await gzipChunkLogger.add({
          id: result.notifyNo ?? result.recordKey ?? index,
          recordKey: result.recordKey,
          notifyNo: result.notifyNo,
          filePath: result.filePath,
          bytes: result.bytes,
          source: "detail",
          group: group.label
        });
      }
      if ((index + 1) % 25 === 0 || index + 1 === group.records.length) {
        console.log(`Fetched group ${group.label} ${index + 1}/${group.records.length}`);
      }
      delete result.detailJson;
      return result;
    }, {
      minTime: DETAIL_REQUEST_DELAY_MS,
      initialConcurrency: Math.max(1, DETAIL_CONCURRENCY_PER_GROUP - 1),
      stableSuccesses: ADAPTIVE_STABLE_SUCCESSES,
      shortCooldownMs: ADAPTIVE_SHORT_COOLDOWN_MS,
      isFailureResult: (result) => Boolean(result?.failed),
      onAdjustment: (event) => {
        console.log(`Adaptive detail ${group.label}: ${event.type} concurrency ${event.previousConcurrency}->${event.concurrency}`);
      }
    });
  } catch (error) {
    await gzipChunkLogger.flush("detail-group-failed");
    await extractWriter?.abort();
    throw error;
  }
  await gzipChunkLogger.flush("detail-group-complete");
  const speed = durationSummary(groupStartedAt);
  const counters = summarizeGroupCounters(results);
  const failures = collectFailures(results);
  let extractSummary = null;
  if (!extractWriter) {
    extractSummary = { enabled: false };
  } else if (failures.length === 0) {
    extractSummary = await extractWriter.finish();
  } else {
    await extractWriter?.abort();
  }
  await logger.info("detail group finished", {
    group: group.label,
    ...speed,
    ...counters,
    extract: extractSummary,
    recordsPerSecond: speed.durationSeconds > 0 ? Number((counters.rows / speed.durationSeconds).toFixed(3)) : null,
    fetchedPerSecond: speed.durationSeconds > 0 ? Number((counters.fetched / speed.durationSeconds).toFixed(3)) : null,
    failures
  });

  return {
    groupKey: group.groupKey,
    label: group.label,
    fileName: group.fileName,
    endpointKey: group.endpointKey,
    recordsRead: group.records.length,
    speed,
    counters,
    extract: extractSummary,
    failures,
    byBidForm: summarizeDetailResults(results)
  };
}

async function createDetailGroupRuntimeContext(group, logger) {
  const extractWriter = DETAIL_EXTRACT_RAW_ENABLED ? await createDetailExtractWriter(group) : null;
  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: `detail-${group.label}`,
    chunkSize: 25
  });

  return {
    group,
    logger,
    extractWriter,
    gzipChunkLogger,
    groupStartedAt: new Date(),
    groupState: {
      groupLabel: group.label,
      consecutiveCooldownSignals: 0,
      cooldownLevel: 0
    },
    results: new Array(group.records.length),
    nextIndex: 0,
    active: 0,
    launched: 0,
    lastLaunchAt: 0
  };
}

function isDetailGroupComplete(context) {
  return context.nextIndex >= context.group.records.length && context.active === 0;
}

function hasPendingDetailRecords(context) {
  return context.nextIndex < context.group.records.length;
}

function summarizeFinishedDetailGroups(contexts) {
  return contexts.filter(isDetailGroupComplete).length;
}

function detailContextLimit(context, totalConcurrency, finishedGroupCount) {
  return detailGroupConcurrencyLimit({
    groupLabel: context.group.label,
    baseConcurrency: DETAIL_CONCURRENCY_PER_GROUP,
    totalConcurrency,
    finishedGroupCount,
    redistributionEnabled: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY
  });
}

function selectLaunchableDetailContext(contexts, totalConcurrency) {
  const finishedGroupCount = summarizeFinishedDetailGroups(contexts);
  const now = Date.now();
  let shortestWaitMs = null;

  for (const context of contexts) {
    if (!hasPendingDetailRecords(context)) {
      continue;
    }
    const limit = detailContextLimit(context, totalConcurrency, finishedGroupCount);
    if (context.active >= limit) {
      continue;
    }

    const waitMs = Math.max(0, DETAIL_REQUEST_DELAY_MS - (now - context.lastLaunchAt));
    if (waitMs === 0) {
      return { context, waitMs: 0 };
    }
    shortestWaitMs = shortestWaitMs === null ? waitMs : Math.min(shortestWaitMs, waitMs);
  }

  return { context: null, waitMs: shortestWaitMs };
}

async function finishDetailGroupRuntimeContext(context) {
  await context.gzipChunkLogger.flush("detail-group-complete");
  const speed = durationSummary(context.groupStartedAt);
  const counters = summarizeGroupCounters(context.results);
  const failures = collectFailures(context.results);
  let extractSummary = null;

  if (!context.extractWriter) {
    extractSummary = { enabled: false };
  } else if (failures.length === 0) {
    extractSummary = await context.extractWriter.finish();
  } else {
    await context.extractWriter?.abort();
  }

  await context.logger.info("detail group finished", {
    group: context.group.label,
    ...speed,
    ...counters,
    extract: extractSummary,
    recordsPerSecond: speed.durationSeconds > 0 ? Number((counters.rows / speed.durationSeconds).toFixed(3)) : null,
    fetchedPerSecond: speed.durationSeconds > 0 ? Number((counters.fetched / speed.durationSeconds).toFixed(3)) : null,
    failures
  });

  return {
    groupKey: context.group.groupKey,
    label: context.group.label,
    fileName: context.group.fileName,
    endpointKey: context.group.endpointKey,
    recordsRead: context.group.records.length,
    speed,
    counters,
    extract: extractSummary,
    failures,
    byBidForm: summarizeDetailResults(context.results)
  };
}

async function runDetailGroupsWithRedistributedConcurrency(runtime, groups, logger) {
  const totalConcurrency = Math.max(
    1,
    Math.min(DETAIL_GROUP_PARALLELISM, groups.length || 1) * DETAIL_CONCURRENCY_PER_GROUP
  );
  const contexts = [];

  for (const group of groups) {
    const context = await createDetailGroupRuntimeContext(group, logger);
    contexts.push(context);
    await logger.info("detail group started", {
      group: group.label,
      records: group.records.length,
      baseConcurrency: DETAIL_CONCURRENCY_PER_GROUP,
      maxTransferConcurrency: detailGroupConcurrencyLimit({
        groupLabel: group.label,
        baseConcurrency: DETAIL_CONCURRENCY_PER_GROUP,
        totalConcurrency,
        finishedGroupCount: Math.max(0, groups.length - 1),
        redistributionEnabled: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY
      }),
      totalConcurrency,
      requestDelayMs: DETAIL_REQUEST_DELAY_MS,
      adaptiveConcurrency: false,
      redistributeIdleGroupConcurrency: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY,
      redistributeTargetGroup: DETAIL_REDISTRIBUTE_TARGET_GROUP
    });
  }

  console.log(
    `Fetching detail groups with shared pool: groups=${groups.length}, totalConcurrency=${totalConcurrency}, basePerGroup=${DETAIL_CONCURRENCY_PER_GROUP}, redistributeTarget=${DETAIL_REDISTRIBUTE_TARGET_GROUP}`
  );

  let active = 0;
  let finished = 0;
  const totalRecords = contexts.reduce((sum, context) => sum + context.group.records.length, 0);

  if (totalRecords === 0) {
    return Promise.all(contexts.map(finishDetailGroupRuntimeContext));
  }

  return new Promise((resolve, reject) => {
    let rejected = false;
    let timer = null;

    function clearLaunchTimer() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }

    function rejectOnce(error) {
      if (rejected) {
        return;
      }
      rejected = true;
      clearLaunchTimer();
      Promise.all(contexts.map(async (context) => {
        await context.gzipChunkLogger.flush("detail-group-failed");
        await context.extractWriter?.abort();
      }))
        .catch(() => undefined)
        .finally(() => reject(error));
    }

    function schedule() {
      if (rejected) {
        return;
      }
      if (finished === totalRecords) {
        Promise.all(contexts.map(finishDetailGroupRuntimeContext)).then(resolve, rejectOnce);
        return;
      }
      if (timer) {
        return;
      }

      while (active < totalConcurrency) {
        const selected = selectLaunchableDetailContext(contexts, totalConcurrency);
        if (!selected.context) {
          if (selected.waitMs !== null && selected.waitMs > 0) {
            timer = setTimeout(() => {
              timer = null;
              schedule();
            }, selected.waitMs);
          }
          return;
        }
        launch(selected.context);
      }
    }

    function launch(context) {
      const index = context.nextIndex;
      const record = context.group.records[index];
      context.nextIndex += 1;
      context.active += 1;
      context.launched += 1;
      context.lastLaunchAt = Date.now();
      active += 1;

      Promise.resolve(fetchDetailGzipWithResume(runtime, record, index, {
        forceRefresh: DETAIL_FORCE_REFRESH,
        logger,
        groupState: context.groupState,
        includeDetailJson: Boolean(context.extractWriter)
      }))
        .then(async (result) => {
          if (!result.failed && context.extractWriter) {
            await context.extractWriter.append(index, result.detailJson);
          }
          if (!result.failed && !result.skipped) {
            await context.gzipChunkLogger.add({
              id: result.notifyNo ?? result.recordKey ?? index,
              recordKey: result.recordKey,
              notifyNo: result.notifyNo,
              filePath: result.filePath,
              bytes: result.bytes,
              source: "detail",
              group: context.group.label
            });
          }
          if ((index + 1) % 25 === 0 || index + 1 === context.group.records.length) {
            console.log(`Fetched group ${context.group.label} ${index + 1}/${context.group.records.length}`);
          }
          delete result.detailJson;
          context.results[index] = result;
        })
        .then(() => {
          context.active -= 1;
          active -= 1;
          finished += 1;
          schedule();
        })
        .catch((error) => {
          context.active -= 1;
          active -= 1;
          rejectOnce(error);
        });
    }

    schedule();
  });
}

export async function fetchDetailGzipByBidForm({
  includeContractorResult = DETAIL_EXTRACT_RAW_ENABLED,
  logContext = FLOW_LOG_CONTEXTS.detailGzip,
  logFilePrefix = "detail-gzip"
} = {}) {
  const logger = await createJobLogFile(logFilePrefix, logContext);
  const jobStartedAt = logger.startedAt;
  try {
  const runtime = await readOrCreateRuntimeToken();
  const sourceGroups = await readEnabledDetailApiGroups();
  const groups = await prepareDetailGroupsForRun(sourceGroups);
  const totalRecords = groups.reduce((sum, group) => sum + group.records.length, 0);
  await fs.mkdir(DETAIL_GZIP_DIR, { recursive: true });
  if (DETAIL_EXTRACT_RAW_ENABLED) {
    await fs.rm(DETAIL_RAW_DIR, { recursive: true, force: true });
    await fs.mkdir(DETAIL_RAW_DIR, { recursive: true });
  }

  console.log(
    `Fetching detail gzip for ${totalRecords} records from ${groups.length} detail API files, groupParallelism=${DETAIL_GROUP_PARALLELISM}, concurrencyPerGroup=${DETAIL_CONCURRENCY_PER_GROUP}, redistributeIdle=${DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY}, forceRefresh=${DETAIL_FORCE_REFRESH}, requestDelayMs=${DETAIL_REQUEST_DELAY_MS}...`
  );
  await logger.info("detail job started", {
    totalRecords,
    groups: summarizeDetailGroups(groups),
    config: {
      groupParallelism: DETAIL_GROUP_PARALLELISM,
      concurrencyPerGroup: DETAIL_CONCURRENCY_PER_GROUP,
      redistributeIdleGroupConcurrency: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY,
      redistributeTargetGroup: DETAIL_REDISTRIBUTE_TARGET_GROUP,
      forceRefresh: DETAIL_FORCE_REFRESH,
      requestDelayMs: DETAIL_REQUEST_DELAY_MS,
      requestTimeoutMs: REQUEST_TIMEOUT_MS,
      retryDelayMs: RETRY_DELAY_MS,
      maxAttempts: DETAIL_MAX_ATTEMPTS,
      cooldownMs: DETAIL_COOLDOWN_MS,
      cooldownEveryFailures: DETAIL_COOLDOWN_EVERY_FAILURES,
      extractRawEnabled: DETAIL_EXTRACT_RAW_ENABLED,
      includeContractorResult
    }
  });

  const groupResults = DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY
    ? await runDetailGroupsWithRedistributedConcurrency(runtime, groups, logger)
    : await runWithConcurrency(
      groups,
      Math.min(DETAIL_GROUP_PARALLELISM, groups.length),
      (group) => fetchDetailGroup(runtime, group, logger)
    );
  const contractorResult = includeContractorResult
    ? await fetchContractorResultGzipByGroups(runtime, sourceGroups, logger)
    : { enabled: false, reason: "detail-only-service" };
  const jobSpeed = durationSummary(jobStartedAt);
  const totals = groupResults.reduce(
    (summary, groupResult) => {
      summary.rows += groupResult.counters.rows;
      summary.fetched += groupResult.counters.fetched;
      summary.skipped += groupResult.counters.skipped;
      summary.failed += groupResult.counters.failed;
      return summary;
    },
    { rows: 0, fetched: 0, skipped: 0, failed: 0 }
  );
  await logger.info("detail job finished", {
    ...jobSpeed,
    ...totals,
    recordsPerSecond: jobSpeed.durationSeconds > 0 ? Number((totals.rows / jobSpeed.durationSeconds).toFixed(3)) : null,
    fetchedPerSecond: jobSpeed.durationSeconds > 0 ? Number((totals.fetched / jobSpeed.durationSeconds).toFixed(3)) : null
  });
  const manifest = {
    generatedAt: jobSpeed.finishedAt,
    mode: "download-and-raw-extract",
    inputDir: DETAIL_GZIP_DIR,
    outputDir: DETAIL_RAW_DIR,
    totals: {
      groups: groupResults.length,
      records: totals.rows,
      extracted: groupResults.reduce((sum, groupResult) => sum + (groupResult.extract?.extracted ?? 0), 0)
    },
    groups: groupResults.map((groupResult) => ({
      groupKey: groupResult.groupKey,
      label: groupResult.label,
      fileName: groupResult.fileName,
      records: groupResult.recordsRead,
      extracted: groupResult.extract?.extracted ?? 0,
      outputFile: groupResult.extract?.outputFile ?? null,
      speed: groupResult.speed
    }))
  };
  await fs.writeFile(DETAIL_RAW_MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");

  const summary = {
    logFile: logger.filePath,
    inputDir: BY_BIDFORM_DIR,
    inputFiles: groups.map((group) => group.fileName),
    enabledBidForms: groups.flatMap((group) => group.bidForms),
    recordsRead: totalRecords,
    detailRecords: totalRecords,
    groupParallelism: DETAIL_GROUP_PARALLELISM,
    concurrencyPerGroup: DETAIL_CONCURRENCY_PER_GROUP,
    redistributeIdleGroupConcurrency: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY,
    redistributeTargetGroup: DETAIL_REDISTRIBUTE_TARGET_GROUP,
    forceRefresh: DETAIL_FORCE_REFRESH,
    requestDelayMs: DETAIL_REQUEST_DELAY_MS,
    detailGzipDir: DETAIL_GZIP_DIR,
    detailRawDir: DETAIL_RAW_DIR,
    manifestFile: DETAIL_RAW_MANIFEST_FILE,
    contractorResult,
    speed: jobSpeed,
    totals,
    groups: summarizeDetailGroups(groups),
    groupResults
  };
  await writeJobResult(logger, "success", summary);
  return summary;
  } catch (error) {
    const speed = durationSummary(jobStartedAt);
    await logger.error("detail job failed", {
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
    const summary = await fetchDetailGzipByBidForm();
    console.log(JSON.stringify(summary, null, 2));
  } catch (error) {
    process.exitCode = 1;
    console.error(`Fetch detail gzip failed: ${error.message}`);
  }
}
