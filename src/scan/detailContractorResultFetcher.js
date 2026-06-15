import fs from "fs/promises";
import { join } from "path";
import {
  CONTRACTOR_RESULT_ENDPOINT_URLS,
  OUTPUT_PATHS,
  SCAN_CONFIG
} from "../config/appConfig.js";
import { createGzipChunkLogger, durationSummary } from "../logging/jobLogFile.js";
import { getDetailApiGroup, getDetailApiGroupKey, normalizeBidForm } from "./detailApiGroups.js";
import {
  assertGzipResponse,
  buildEndpointWithRuntimeToken,
  decodeResponse,
  delay,
  getRecordKey,
  isRetryableStatus,
  createOrderedNdjsonWriter,
  requestBuffer,
  runWithAdaptiveConcurrency,
  runWithConcurrency,
  safeGroupFileName,
  writeFileAtomic
} from "./gzipSupport.js";
import { groupConcurrencyLimit } from "./groupConcurrencyPlanner.js";

const CONTRACTOR_RESULT_GZIP_DIR = OUTPUT_PATHS.contractorResultGzipDir;
const CONTRACTOR_RESULT_RAW_DIR = OUTPUT_PATHS.contractorResultRawDir;
const CONTRACTOR_RESULT_RAW_MANIFEST_FILE = join(CONTRACTOR_RESULT_RAW_DIR, "manifest.json");

const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const DETAIL_REQUEST_DELAY_MS = Math.max(0, SCAN_CONFIG.detailRequestDelayMs);
const DETAIL_GROUP_PARALLELISM = SCAN_CONFIG.detailGroupParallelism;
const DETAIL_CONCURRENCY_PER_GROUP = SCAN_CONFIG.detailConcurrencyPerGroup;
const DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY = SCAN_CONFIG.detailRedistributeIdleGroupConcurrency;
const CONTRACTOR_RESULT_REDISTRIBUTE_TARGET_GROUP = "detail";
const DETAIL_MAX_ATTEMPTS = SCAN_CONFIG.detailMaxAttempts;
const DETAIL_COOLDOWN_MS = SCAN_CONFIG.detailCooldownMs;
const DETAIL_COOLDOWN_EVERY_FAILURES = SCAN_CONFIG.detailCooldownEveryFailures;
const ADAPTIVE_CONCURRENCY = SCAN_CONFIG.adaptiveConcurrency;
const ADAPTIVE_STABLE_SUCCESSES = SCAN_CONFIG.adaptiveStableSuccesses;
const ADAPTIVE_SHORT_COOLDOWN_MS = SCAN_CONFIG.adaptiveShortCooldownMs;
const CONTRACTOR_RESULT_ENABLED = SCAN_CONFIG.detailContractorResultEnabled;
const CONTRACTOR_RESULT_FORCE_REFRESH = SCAN_CONFIG.detailContractorResultForceRefresh;
const CONTRACTOR_RESULT_REQUIRED = SCAN_CONFIG.detailContractorResultRequired;

export function getContractorResultEndpointKey(groupKey) {
  if (groupKey === "onlineReoffer") {
    return "detail";
  }
  if (groupKey === "ldt" || groupKey === "vkAdb") {
    return "expose";
  }
  return null;
}

export function getContractorResultEndpointKeyForBidForm(bidForm) {
  return getContractorResultEndpointKey(getDetailApiGroupKey(normalizeBidForm(bidForm)));
}

export function buildContractorResultPayload(record) {
  return {
    id: record?.id ?? null,
    notifyId: record?.notifyId ?? null,
    notifyNo: record?.notifyNo ?? null,
    bidForm: record?.bidForm ?? null
  };
}

function contractorResultEndpoint(group, runtime) {
  const endpointKey = getContractorResultEndpointKey(group.groupKey);
  if (!endpointKey) {
    return null;
  }
  return buildEndpointWithRuntimeToken(CONTRACTOR_RESULT_ENDPOINT_URLS[endpointKey], runtime.token);
}

function contractorResultFileName(record, index) {
  const key = getRecordKey(record) || record?.notifyNo || String(index + 1);
  return `${safeGroupFileName(key)}.gz`;
}

function contractorResultGroupDir(group) {
  return join(CONTRACTOR_RESULT_GZIP_DIR, group.label);
}

function parseContractorResultJson(buffer, contentEncoding = "gzip") {
  return JSON.parse(decodeResponse(buffer, contentEncoding).toString("utf-8"));
}

async function readContractorResultJsonFromGzip(filePath) {
  return parseContractorResultJson(await fs.readFile(filePath), "gzip");
}

async function isValidContractorResultGzip(filePath) {
  try {
    await readContractorResultJsonFromGzip(filePath);
    return true;
  } catch {
    return false;
  }
}

async function createContractorResultWriter(group) {
  await fs.mkdir(CONTRACTOR_RESULT_RAW_DIR, { recursive: true });
  const outputFile = join(CONTRACTOR_RESULT_RAW_DIR, group.fileName);
  const writer = await createOrderedNdjsonWriter(outputFile);

  return {
    append(index, row) {
      return writer.append(index, row);
    },
    async finish() {
      return writer.finish(`contractor-result ${group.label}`);
    },
    async abort() {
      await writer.abort();
    }
  };
}

function rawContractorResultRow(record, contractorResultJson) {
  return {
    sourceRecord: buildContractorResultPayload(record),
    contractorResult: contractorResultJson
  };
}

function failureRawRow(record, result) {
  return {
    sourceRecord: buildContractorResultPayload(record),
    contractorResult: null,
    contractorResultFailed: true,
    error: result.error
  };
}

async function fetchContractorResultOnce(runtime, group, record, index) {
  const endpoint = contractorResultEndpoint(group, runtime);
  if (!endpoint) {
    throw new Error(`Unsupported contractor-result group ${group.groupKey}.`);
  }

  const body = JSON.stringify(buildContractorResultPayload(record));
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
      flowKey: "contractor-result"
    },
    body
  );

  if (response.statusCode < 200 || response.statusCode >= 300) {
    if (isRetryableStatus(response.statusCode)) {
      const error = new Error(`Contractor-result ${record?.notifyNo ?? getRecordKey(record) ?? index} retryable status ${response.statusCode}.`);
      error.retryable = true;
      error.statusCode = response.statusCode;
      throw error;
    }
    throw new Error(`Contractor-result ${record?.notifyNo ?? getRecordKey(record) ?? index} failed with status ${response.statusCode}.`);
  }

  assertGzipResponse(response, `Contractor-result ${record?.notifyNo ?? getRecordKey(record) ?? index}`);
  const decodedBuffer = response.decodedBuffer ?? decodeResponse(response.buffer, response.headers["content-encoding"]);
  const contractorResultJson = JSON.parse(decodedBuffer.toString("utf-8"));

  const outputDir = contractorResultGroupDir(group);
  await fs.mkdir(outputDir, { recursive: true });
  const filePath = join(outputDir, contractorResultFileName(record, index));
  await writeFileAtomic(filePath, response.buffer);

  return {
    bidForm: record?.bidForm ?? null,
    recordKey: getRecordKey(record),
    notifyNo: record?.notifyNo ?? null,
    filePath,
    statusCode: response.statusCode,
    contentEncoding: response.headers["content-encoding"] ?? null,
    bytes: response.buffer.length,
    contractorResultJson
  };
}

function recordLabel(record, index) {
  return record?.notifyNo ?? getRecordKey(record) ?? index;
}

function errorSummary(error) {
  return {
    message: error.message,
    code: error.code ?? null,
    statusCode: error.statusCode ?? null,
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

async function applyCooldownIfNeeded(error, state, record, index, logger) {
  if (!isCooldownSignal(error)) {
    state.consecutiveCooldownSignals = 0;
    return;
  }

  state.consecutiveCooldownSignals += 1;
  if (state.consecutiveCooldownSignals < DETAIL_COOLDOWN_EVERY_FAILURES) {
    return;
  }

  const cooldownMs = nextCooldownMs(state, DETAIL_COOLDOWN_MS);
  await logger?.warn("contractor-result group cooldown", {
    group: state.groupLabel,
    record: recordLabel(record, index),
    cooldownMs,
    consecutiveSignals: state.consecutiveCooldownSignals,
    reason: isLikelyHtmlBlock(error) ? "html-block" : "network",
    error: errorSummary(error)
  });
  console.warn(
    `Group ${state.groupLabel} contractor-result cooling down for ${Math.round(cooldownMs / 1000)}s after ${state.consecutiveCooldownSignals} block/network signals...`
  );
  state.consecutiveCooldownSignals = 0;
  await delay(cooldownMs);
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

async function fetchContractorResultWithResume(runtime, group, record, index, {
  forceRefresh = false,
  logger = null,
  groupState = null
} = {}) {
  const filePath = join(contractorResultGroupDir(group), contractorResultFileName(record, index));
  if (!forceRefresh && await isValidContractorResultGzip(filePath)) {
    return {
      bidForm: record?.bidForm ?? null,
      recordKey: getRecordKey(record),
      notifyNo: record?.notifyNo ?? null,
      filePath,
      skipped: true,
      contractorResultJson: await readContractorResultJsonFromGzip(filePath)
    };
  }

  let attempt = 1;
  while (true) {
    try {
      const result = await fetchContractorResultOnce(runtime, group, record, index);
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
        await logger?.error("contractor-result record failed after max attempts", {
          record: recordLabel(record, index),
          attempts: attempt,
          error: errorSummary(error)
        });
        return failureResult(record, index, error, attempt);
      }

      if (!retryable && !isLikelyHtmlBlock(error)) {
        await logger?.error("contractor-result record failed with non-retryable error", {
          record: recordLabel(record, index),
          attempts: attempt,
          error: errorSummary(error)
        });
        return failureResult(record, index, error, attempt);
      }

      console.warn(
        `Contractor-result ${recordLabel(record, index)} paused after attempt ${attempt}: ${error.message}. Retrying in ${Math.round(RETRY_DELAY_MS / 1000)}s...`
      );
      await logger?.warn("contractor-result record retry", {
        record: recordLabel(record, index),
        attempt,
        retryInMs: RETRY_DELAY_MS,
        error: errorSummary(error)
      });
      attempt += 1;
      await delay(RETRY_DELAY_MS);
    }
  }
}

export async function fetchContractorResultTask(runtime, record, {
  index = 0,
  logger = null,
  groupKey = null
} = {}) {
  const resolvedGroupKey = groupKey ?? getDetailApiGroupKey(record?.bidForm);
  const groupDefinition = getDetailApiGroup(resolvedGroupKey);
  const endpointKey = getContractorResultEndpointKey(resolvedGroupKey);
  if (!groupDefinition || !endpointKey) {
    return {
      bidForm: record?.bidForm ?? null,
      recordKey: getRecordKey(record),
      notifyNo: record?.notifyNo ?? null,
      skipped: true,
      reason: "unsupported-contractor-result-group"
    };
  }

  await fs.mkdir(contractorResultGroupDir({ groupKey: resolvedGroupKey, ...groupDefinition }), { recursive: true });
  return fetchContractorResultWithResume(
    runtime,
    { groupKey: resolvedGroupKey, ...groupDefinition, records: [record] },
    record,
    index,
    {
      forceRefresh: CONTRACTOR_RESULT_FORCE_REFRESH,
      logger
    }
  );
}

function summarizeCounters(results) {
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

async function fetchContractorResultGroup(runtime, group, logger) {
  const groupStartedAt = new Date();
  const writer = await createContractorResultWriter(group);
  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: `contractor-result-${group.label}`,
    chunkSize: 25
  });
  const groupState = {
    groupLabel: group.label,
    consecutiveCooldownSignals: 0,
    cooldownLevel: 0
  };
  const runConcurrent = ADAPTIVE_CONCURRENCY ? runWithAdaptiveConcurrency : runWithConcurrency;

  console.log(
    `Fetching contractor-result group ${group.label}: records=${group.records.length}, concurrency=${DETAIL_CONCURRENCY_PER_GROUP}, requestDelayMs=${DETAIL_REQUEST_DELAY_MS}, adaptive=${ADAPTIVE_CONCURRENCY}`
  );
  await logger.info("contractor-result group started", {
    group: group.label,
    records: group.records.length,
    concurrency: DETAIL_CONCURRENCY_PER_GROUP,
    requestDelayMs: DETAIL_REQUEST_DELAY_MS,
    adaptiveConcurrency: ADAPTIVE_CONCURRENCY
  });

  let results;
  try {
    results = await runConcurrent(group.records, DETAIL_CONCURRENCY_PER_GROUP, async (record, index) => {
      const result = await fetchContractorResultWithResume(runtime, group, record, index, {
        forceRefresh: CONTRACTOR_RESULT_FORCE_REFRESH,
        logger,
        groupState
      });

      await writer.append(
        index,
        result.failed
          ? failureRawRow(record, result)
          : rawContractorResultRow(record, result.contractorResultJson)
      );

      if (!result.failed && !result.skipped) {
        await gzipChunkLogger.add({
          id: result.notifyNo ?? result.recordKey ?? index,
          recordKey: result.recordKey,
          notifyNo: result.notifyNo,
          filePath: result.filePath,
          bytes: result.bytes,
          source: "contractor-result",
          group: group.label
        });
      }
      if ((index + 1) % 25 === 0 || index + 1 === group.records.length) {
        console.log(`Fetched contractor-result group ${group.label} ${index + 1}/${group.records.length}`);
      }
      delete result.contractorResultJson;
      return result;
    }, {
      minTime: DETAIL_REQUEST_DELAY_MS,
      initialConcurrency: Math.max(1, DETAIL_CONCURRENCY_PER_GROUP - 1),
      stableSuccesses: ADAPTIVE_STABLE_SUCCESSES,
      shortCooldownMs: ADAPTIVE_SHORT_COOLDOWN_MS,
      isFailureResult: (result) => Boolean(result?.failed),
      onAdjustment: (event) => {
        console.log(`Adaptive contractor-result ${group.label}: ${event.type} concurrency ${event.previousConcurrency}->${event.concurrency}`);
      }
    });
  } catch (error) {
    await gzipChunkLogger.flush("contractor-result-group-failed");
    await writer.abort();
    throw error;
  }

  await gzipChunkLogger.flush("contractor-result-group-complete");
  const speed = durationSummary(groupStartedAt);
  const counters = summarizeCounters(results);
  const failures = collectFailures(results);

  if (CONTRACTOR_RESULT_REQUIRED && failures.length > 0) {
    await writer.abort();
    throw new Error(`Contractor-result group ${group.label} failed for ${failures.length} records.`);
  }

  const rawSummary = await writer.finish();
  await logger.info("contractor-result group finished", {
    group: group.label,
    ...speed,
    ...counters,
    raw: rawSummary,
    recordsPerSecond: speed.durationSeconds > 0 ? Number((counters.rows / speed.durationSeconds).toFixed(3)) : null,
    fetchedPerSecond: speed.durationSeconds > 0 ? Number((counters.fetched / speed.durationSeconds).toFixed(3)) : null,
    failures
  });

  return {
    groupKey: group.groupKey,
    label: group.label,
    fileName: group.fileName,
    endpointKey: getContractorResultEndpointKey(group.groupKey),
    recordsRead: group.records.length,
    speed,
    counters,
    raw: rawSummary,
    failures
  };
}

async function createContractorResultRuntimeContext(group, logger) {
  const writer = await createContractorResultWriter(group);
  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: `contractor-result-${group.label}`,
    chunkSize: 25
  });

  return {
    group,
    logger,
    writer,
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
    lastLaunchAt: 0
  };
}

function isContractorResultGroupComplete(context) {
  return context.nextIndex >= context.group.records.length && context.active === 0;
}

function hasPendingContractorResultRecords(context) {
  return context.nextIndex < context.group.records.length;
}

function contractorResultContextLimit(context, totalConcurrency, finishedGroupCount) {
  return groupConcurrencyLimit({
    groupLabel: context.group.label,
    baseConcurrency: DETAIL_CONCURRENCY_PER_GROUP,
    totalConcurrency,
    finishedGroupCount,
    redistributionEnabled: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY,
    targetGroupLabel: CONTRACTOR_RESULT_REDISTRIBUTE_TARGET_GROUP
  });
}

function selectLaunchableContractorResultContext(contexts, totalConcurrency) {
  const finishedGroupCount = contexts.filter(isContractorResultGroupComplete).length;
  const now = Date.now();
  let shortestWaitMs = null;

  for (const context of contexts) {
    if (!hasPendingContractorResultRecords(context)) {
      continue;
    }
    const limit = contractorResultContextLimit(context, totalConcurrency, finishedGroupCount);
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

async function finishContractorResultRuntimeContext(context) {
  await context.gzipChunkLogger.flush("contractor-result-group-complete");
  const speed = durationSummary(context.groupStartedAt);
  const counters = summarizeCounters(context.results);
  const failures = collectFailures(context.results);

  if (CONTRACTOR_RESULT_REQUIRED && failures.length > 0) {
    await context.writer.abort();
    throw new Error(`Contractor-result group ${context.group.label} failed for ${failures.length} records.`);
  }

  const rawSummary = await context.writer.finish();
  await context.logger.info("contractor-result group finished", {
    group: context.group.label,
    ...speed,
    ...counters,
    raw: rawSummary,
    recordsPerSecond: speed.durationSeconds > 0 ? Number((counters.rows / speed.durationSeconds).toFixed(3)) : null,
    fetchedPerSecond: speed.durationSeconds > 0 ? Number((counters.fetched / speed.durationSeconds).toFixed(3)) : null,
    failures
  });

  return {
    groupKey: context.group.groupKey,
    label: context.group.label,
    fileName: context.group.fileName,
    endpointKey: getContractorResultEndpointKey(context.group.groupKey),
    recordsRead: context.group.records.length,
    speed,
    counters,
    raw: rawSummary,
    failures
  };
}

async function runContractorResultGroupsWithRedistributedConcurrency(runtime, groups, logger) {
  const totalConcurrency = Math.max(
    1,
    Math.min(DETAIL_GROUP_PARALLELISM, groups.length || 1) * DETAIL_CONCURRENCY_PER_GROUP
  );
  const contexts = [];

  for (const group of groups) {
    const context = await createContractorResultRuntimeContext(group, logger);
    contexts.push(context);
    await logger.info("contractor-result group started", {
      group: group.label,
      records: group.records.length,
      baseConcurrency: DETAIL_CONCURRENCY_PER_GROUP,
      maxTransferConcurrency: groupConcurrencyLimit({
        groupLabel: group.label,
        baseConcurrency: DETAIL_CONCURRENCY_PER_GROUP,
        totalConcurrency,
        finishedGroupCount: Math.max(0, groups.length - 1),
        redistributionEnabled: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY,
        targetGroupLabel: CONTRACTOR_RESULT_REDISTRIBUTE_TARGET_GROUP
      }),
      totalConcurrency,
      requestDelayMs: DETAIL_REQUEST_DELAY_MS,
      adaptiveConcurrency: false,
      redistributeIdleGroupConcurrency: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY,
      redistributeTargetGroup: CONTRACTOR_RESULT_REDISTRIBUTE_TARGET_GROUP
    });
  }

  console.log(
    `Fetching contractor-result groups with shared pool: groups=${groups.length}, totalConcurrency=${totalConcurrency}, basePerGroup=${DETAIL_CONCURRENCY_PER_GROUP}, redistributeTarget=${CONTRACTOR_RESULT_REDISTRIBUTE_TARGET_GROUP}`
  );

  let active = 0;
  let finished = 0;
  const totalRecords = contexts.reduce((sum, context) => sum + context.group.records.length, 0);

  if (totalRecords === 0) {
    return Promise.all(contexts.map(finishContractorResultRuntimeContext));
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
        await context.gzipChunkLogger.flush("contractor-result-group-failed");
        await context.writer.abort();
      }))
        .catch(() => undefined)
        .finally(() => reject(error));
    }

    function schedule() {
      if (rejected) {
        return;
      }
      if (finished === totalRecords) {
        Promise.all(contexts.map(finishContractorResultRuntimeContext)).then(resolve, rejectOnce);
        return;
      }
      if (timer) {
        return;
      }

      while (active < totalConcurrency) {
        const selected = selectLaunchableContractorResultContext(contexts, totalConcurrency);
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
      context.lastLaunchAt = Date.now();
      active += 1;

      Promise.resolve(fetchContractorResultWithResume(runtime, context.group, record, index, {
        forceRefresh: CONTRACTOR_RESULT_FORCE_REFRESH,
        logger,
        groupState: context.groupState
      }))
        .then(async (result) => {
          await context.writer.append(
            index,
            result.failed
              ? failureRawRow(record, result)
              : rawContractorResultRow(record, result.contractorResultJson)
          );

          if (!result.failed && !result.skipped) {
            await context.gzipChunkLogger.add({
              id: result.notifyNo ?? result.recordKey ?? index,
              recordKey: result.recordKey,
              notifyNo: result.notifyNo,
              filePath: result.filePath,
              bytes: result.bytes,
              source: "contractor-result",
              group: context.group.label
            });
          }
          if ((index + 1) % 25 === 0 || index + 1 === context.group.records.length) {
            console.log(`Fetched contractor-result group ${context.group.label} ${index + 1}/${context.group.records.length}`);
          }
          delete result.contractorResultJson;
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

export async function fetchContractorResultGzipByGroups(runtime, groups, logger) {
  if (!CONTRACTOR_RESULT_ENABLED) {
    const summary = {
      enabled: false,
      reason: "DETAIL_CONTRACTOR_RESULT_ENABLED=false",
      recordsRead: 0,
      totals: { rows: 0, fetched: 0, skipped: 0, failed: 0 },
      groupResults: []
    };
    await logger.info("contractor-result skipped", summary);
    return summary;
  }

  const startedAt = new Date();
  const groupsWithEndpoint = groups.filter((group) => getContractorResultEndpointKey(group.groupKey));
  const totalRecords = groupsWithEndpoint.reduce((sum, group) => sum + group.records.length, 0);
  await fs.mkdir(CONTRACTOR_RESULT_GZIP_DIR, { recursive: true });
  await fs.rm(CONTRACTOR_RESULT_RAW_DIR, { recursive: true, force: true });
  await fs.mkdir(CONTRACTOR_RESULT_RAW_DIR, { recursive: true });

  await logger.info("contractor-result job started", {
    totalRecords,
    groups: groupsWithEndpoint.map((group) => ({
      groupKey: group.groupKey,
      label: group.label,
      records: group.records.length,
      endpointKey: getContractorResultEndpointKey(group.groupKey)
    })),
    config: {
      groupParallelism: DETAIL_GROUP_PARALLELISM,
      concurrencyPerGroup: DETAIL_CONCURRENCY_PER_GROUP,
      redistributeIdleGroupConcurrency: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY,
      redistributeTargetGroup: CONTRACTOR_RESULT_REDISTRIBUTE_TARGET_GROUP,
      forceRefresh: CONTRACTOR_RESULT_FORCE_REFRESH,
      required: CONTRACTOR_RESULT_REQUIRED,
      requestDelayMs: DETAIL_REQUEST_DELAY_MS,
      requestTimeoutMs: REQUEST_TIMEOUT_MS,
      retryDelayMs: RETRY_DELAY_MS,
      maxAttempts: DETAIL_MAX_ATTEMPTS,
      cooldownMs: DETAIL_COOLDOWN_MS,
      cooldownEveryFailures: DETAIL_COOLDOWN_EVERY_FAILURES
    }
  });

  const groupResults = DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY
    ? await runContractorResultGroupsWithRedistributedConcurrency(runtime, groupsWithEndpoint, logger)
    : await runWithConcurrency(
      groupsWithEndpoint,
      Math.min(DETAIL_GROUP_PARALLELISM, groupsWithEndpoint.length || 1),
      (group) => fetchContractorResultGroup(runtime, group, logger)
    );

  const speed = durationSummary(startedAt);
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
  const manifest = {
    generatedAt: speed.finishedAt,
    mode: "download-and-contractor-result-raw-extract",
    inputDir: CONTRACTOR_RESULT_GZIP_DIR,
    outputDir: CONTRACTOR_RESULT_RAW_DIR,
    required: CONTRACTOR_RESULT_REQUIRED,
    totals,
    groups: groupResults.map((groupResult) => ({
      groupKey: groupResult.groupKey,
      label: groupResult.label,
      fileName: groupResult.fileName,
      endpointKey: groupResult.endpointKey,
      records: groupResult.recordsRead,
      rawRows: groupResult.raw?.rows ?? 0,
      outputFile: groupResult.raw?.outputFile ?? null,
      speed: groupResult.speed,
      failures: groupResult.failures
    }))
  };
  await fs.writeFile(CONTRACTOR_RESULT_RAW_MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");

  const summary = {
    enabled: true,
    contractorResultGzipDir: CONTRACTOR_RESULT_GZIP_DIR,
    contractorResultRawDir: CONTRACTOR_RESULT_RAW_DIR,
    manifestFile: CONTRACTOR_RESULT_RAW_MANIFEST_FILE,
    recordsRead: totalRecords,
    redistributeIdleGroupConcurrency: DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY,
    redistributeTargetGroup: CONTRACTOR_RESULT_REDISTRIBUTE_TARGET_GROUP,
    speed,
    totals,
    groupResults
  };
  await logger.info("contractor-result job finished", summary);
  return summary;
}
