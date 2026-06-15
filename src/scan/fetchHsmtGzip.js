import fs from "fs/promises";
import { join } from "path";
import { fileURLToPath } from "url";
import {
  HSMT_ENDPOINT_URLS,
  OUTPUT_PATHS,
  SCAN_CONFIG
} from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import {
  createGzipChunkLogger,
  createJobLogFile,
  durationSummary,
  errorSummary,
  writeJobResult
} from "../logging/jobLogFile.js";
import {
  buildEndpointWithRuntimeToken,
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
import {
  buildHsmtRequests,
  getEnabledHsmtEndpointGroups
} from "./hsmtPayloadBuilder.js";
import {
  getDetailApiGroup,
  getDetailApiGroupKey
} from "./detailApiGroups.js";

const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const FORCE_REFRESH = SCAN_CONFIG.hsmtForceRefresh;
const GROUP_PARALLELISM = SCAN_CONFIG.hsmtGroupParallelism;
const CONCURRENCY_PER_GROUP = SCAN_CONFIG.hsmtConcurrencyPerGroup;
const REQUEST_DELAY_MS = Math.max(0, SCAN_CONFIG.hsmtRequestDelayMs);
const MAX_ATTEMPTS = SCAN_CONFIG.hsmtMaxAttempts;
const COOLDOWN_MS = SCAN_CONFIG.hsmtCooldownMs;
const COOLDOWN_EVERY_FAILURES = SCAN_CONFIG.hsmtCooldownEveryFailures;
const ADAPTIVE_STABLE_SUCCESSES = SCAN_CONFIG.adaptiveStableSuccesses;
const ADAPTIVE_SHORT_COOLDOWN_MS = SCAN_CONFIG.adaptiveShortCooldownMs;
const MANIFEST_FILE = join(OUTPUT_PATHS.hsmtDir, "manifest.json");
const ENDPOINT_OUTPUTS = ["tbmcgtt-hsmt", "tbmt-hsmt"];

export function hsmtGzipFilePath(request) {
  return join(
    OUTPUT_PATHS.hsmtGzipDir,
    request.groupLabel,
    `${safeGroupFileName(request.notifyNo)}.gz`
  );
}

function endpointUrl(runtime, endpointKey) {
  return buildEndpointWithRuntimeToken(HSMT_ENDPOINT_URLS[endpointKey], runtime.token);
}

async function readGzipJson(filePath) {
  return JSON.parse(decodeResponse(await fs.readFile(filePath), "gzip").toString("utf-8"));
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
  await logger?.warn("hsmt cooldown", {
    label,
    cooldownMs,
    consecutiveSignals: state.consecutiveCooldownSignals,
    error: errorSummary(error)
  });
  console.warn(`HSMT cooling down for ${Math.round(cooldownMs / 1000)}s after ${state.consecutiveCooldownSignals} block/network signals...`);
  state.consecutiveCooldownSignals = 0;
  await delay(cooldownMs);
}

export async function requestHsmtJsonWithRetry({
  runtime,
  request,
  gzipFilePath,
  logger,
  state
}) {
  if (!FORCE_REFRESH) {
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

  const url = endpointUrl(runtime, request.endpointKey);
  const body = JSON.stringify(request.payload);
  const label = `hsmt-${request.groupLabel}-${request.notifyNo}`;
  let attempt = 1;

  while (true) {
    try {
      const response = await requestGzipToFile(
        url,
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
          flowKey: "hsmt"
        },
        body,
        gzipFilePath,
        label
      );
      const json = await readGzipJson(gzipFilePath);
      state.consecutiveCooldownSignals = 0;
      state.cooldownLevel = 0;
      return {
        json,
        filePath: gzipFilePath,
        skipped: false,
        bytes: response.bytes,
        contentEncoding: response.contentEncoding ?? response.headers["content-encoding"] ?? null
      };
    } catch (error) {
      await applyCooldownIfNeeded(error, state, label, logger);
      const retryable = error.retryable || ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(error.code);
      if (attempt >= MAX_ATTEMPTS || (!retryable && !isLikelyHtmlBlock(error))) {
        await logger?.error("hsmt request failed", {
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

      await logger?.warn("hsmt request retry", {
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

export async function fetchHsmtTask(runtime, request, {
  logger = null,
  state = { consecutiveCooldownSignals: 0, cooldownLevel: 0 }
} = {}) {
  const gzipFilePath = hsmtGzipFilePath(request);
  const result = await requestHsmtJsonWithRetry({
    runtime,
    request,
    gzipFilePath,
    logger,
    state
  });
  return {
    groupLabel: request.groupLabel,
    endpointKey: request.endpointKey,
    endpointOutput: request.endpointOutput,
    notifyNo: request.notifyNo,
    failed: Boolean(result.failed),
    skipped: Boolean(result.skipped),
    filePath: result.filePath ?? gzipFilePath,
    bytes: result.bytes ?? 0,
    error: result.error ?? null
  };
}

async function fetchHsmtRequestGroup(runtime, requests, {
  logger = null,
  state = { consecutiveCooldownSignals: 0, cooldownLevel: 0 }
} = {}) {
  const counters = {
    processed: 0,
    succeeded: 0,
    skipped: 0,
    failed: 0
  };

  await runWithAdaptiveConcurrency(requests, CONCURRENCY_PER_GROUP, async (request) => {
    const result = await fetchHsmtTask(runtime, request, { logger, state });
    counters.processed += 1;
    if (result.failed) {
      counters.failed += 1;
    } else if (result.skipped) {
      counters.skipped += 1;
    } else {
      counters.succeeded += 1;
    }
    return result;
  }, {
    minTime: REQUEST_DELAY_MS,
    initialConcurrency: Math.max(1, CONCURRENCY_PER_GROUP - 1),
    stableSuccesses: ADAPTIVE_STABLE_SUCCESSES,
    shortCooldownMs: ADAPTIVE_SHORT_COOLDOWN_MS,
    isFailureResult: (result) => Boolean(result?.failed),
    onAdjustment: () => {}
  });

  return counters;
}

export async function fetchHsmtRequestBatch(runtime, requests, {
  logger = null
} = {}) {
  const requestsByGroup = new Map();
  for (const request of Array.isArray(requests) ? requests : []) {
    if (!request?.groupLabel) {
      continue;
    }
    if (!requestsByGroup.has(request.groupLabel)) {
      requestsByGroup.set(request.groupLabel, []);
    }
    requestsByGroup.get(request.groupLabel).push(request);
  }

  const counters = {
    processed: 0,
    succeeded: 0,
    skipped: 0,
    failed: 0,
    groups: requestsByGroup.size
  };

  const groupEntries = [...requestsByGroup.entries()];
  await runWithConcurrency(groupEntries, GROUP_PARALLELISM, async ([groupLabel, groupRequests]) => {
    await fs.mkdir(join(OUTPUT_PATHS.hsmtGzipDir, groupLabel), { recursive: true });
    const groupCounters = await fetchHsmtRequestGroup(runtime, groupRequests, {
      logger,
      state: { consecutiveCooldownSignals: 0, cooldownLevel: 0 }
    });
    counters.processed += groupCounters.processed;
    counters.succeeded += groupCounters.succeeded;
    counters.skipped += groupCounters.skipped;
    counters.failed += groupCounters.failed;
  });

  return {
    ...counters,
    failed: counters.failed > 0,
    failedCount: counters.failed,
    skippedCount: counters.skipped,
    succeededCount: counters.succeeded,
    processedCount: counters.processed
  };
}

function cleanHsmtRow(request, result) {
  return {
    groupLabel: request.groupLabel,
    endpointKey: request.endpointKey,
    endpointOutput: request.endpointOutput,
    notifyNo: request.notifyNo,
    sourceRecord: request.sourceRecord,
    filePath: result.filePath ?? null,
    skipped: Boolean(result.skipped),
    bytes: result.bytes ?? 0,
    hsmt: result.json ?? null
  };
}

function failedHsmtRow(request, result) {
  return {
    groupLabel: request.groupLabel,
    endpointKey: request.endpointKey,
    endpointOutput: request.endpointOutput,
    notifyNo: request.notifyNo,
    sourceRecord: request.sourceRecord,
    failed: true,
    error: result.error,
    hsmt: null
  };
}

async function prepareOutputWriters() {
  await fs.mkdir(OUTPUT_PATHS.hsmtDir, { recursive: true });
  await fs.mkdir(OUTPUT_PATHS.hsmtGzipDir, { recursive: true });
  await fs.rm(OUTPUT_PATHS.hsmtRawDir, { recursive: true, force: true });
  await fs.rm(OUTPUT_PATHS.hsmtCleanDir, { recursive: true, force: true });
  await fs.mkdir(OUTPUT_PATHS.hsmtRawDir, { recursive: true });
  await fs.mkdir(OUTPUT_PATHS.hsmtCleanDir, { recursive: true });

  const writers = new Map();
  for (const output of ENDPOINT_OUTPUTS) {
    writers.set(output, {
      raw: await createNdjsonWriter(join(OUTPUT_PATHS.hsmtRawDir, `${output}.raw.ndjson`)),
      clean: await createNdjsonWriter(join(OUTPUT_PATHS.hsmtCleanDir, `${output}.ndjson`))
    });
  }
  return writers;
}

async function finishOutputWriters(writers) {
  const output = {};
  for (const [endpointOutput, pair] of writers.entries()) {
    output[endpointOutput] = {
      raw: await pair.raw.finish(),
      clean: await pair.clean.finish()
    };
  }
  return output;
}

async function abortOutputWriters(writers) {
  await Promise.all(
    [...writers.values()].flatMap((pair) => [pair.raw.abort(), pair.clean.abort()])
  );
}

async function loadFilteredRows(logger) {
  try {
    const rows = await readRecordsFile(OUTPUT_PATHS.filteredOutputFile);
    if (!Array.isArray(rows)) {
      throw new Error("filtered output is not an array");
    }
    await logger.info("hsmt filtered source loaded", {
      sourceFile: OUTPUT_PATHS.filteredOutputFile,
      rows: rows.length
    });
    return rows;
  } catch (error) {
    throw new Error(`HSMT flow requires filtered source ${OUTPUT_PATHS.filteredOutputFile}. Run npm run scan:gzip:bulk first. ${error.message}`);
  }
}

async function loadGroupRequests(group, filteredRows, logger) {
  const rows = filteredRows.filter((row) => groupLabelForRecord(row) === group.label);

  const detailRawRows = await readDetailRawRows(group, logger);
  const built = buildHsmtRequests(mergeDetailRawRows(rows, detailRawRows), group);
  await logger.info("hsmt source group loaded", {
    groupLabel: group.label,
    sourceFile: OUTPUT_PATHS.filteredOutputFile,
    detailRawRows: detailRawRows.length,
    inputRows: built.inputRows,
    uniqueNotifyNos: built.uniqueNotifyNos,
    missingNotifyNo: built.missingNotifyNo.length
  });
  return built;
}

function groupLabelForRecord(record) {
  const groupKey = getDetailApiGroupKey(record?.bidForm);
  return getDetailApiGroup(groupKey)?.label ?? null;
}

async function readDetailRawRows(group, logger) {
  const filePath = join(OUTPUT_PATHS.detailRawDir, `${group.label}.ndjson`);
  try {
    const rows = await readRecordsFile(filePath);
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    await logger.warn("hsmt detail raw source missing", {
      groupLabel: group.label,
      filePath,
      error: error.message
    });
    return [];
  }
}

export function mergeDetailRawRows(sourceRows, detailRawRows) {
  const detailRawByNotifyNo = new Map();
  for (const row of detailRawRows) {
    if (row?.notifyNo) {
      detailRawByNotifyNo.set(String(row.notifyNo), row);
    }
  }

  return sourceRows.map((row) => {
    const raw = detailRawByNotifyNo.get(String(row?.notifyNo ?? ""));
    return raw ? { ...row, ...raw } : row;
  });
}

async function processGroup({
  group,
  requests,
  runtime,
  writers,
  logger,
  counters
}) {
  await fs.mkdir(join(OUTPUT_PATHS.hsmtGzipDir, group.label), { recursive: true });
  const gzipChunkLogger = createGzipChunkLogger(logger, {
    flow: `hsmt-${group.label}`,
    chunkSize: 25
  });
  const state = { consecutiveCooldownSignals: 0, cooldownLevel: 0 };

  try {
    await runWithAdaptiveConcurrency(requests, CONCURRENCY_PER_GROUP, async (request, index) => {
      const gzipFilePath = hsmtGzipFilePath(request);
      const result = await requestHsmtJsonWithRetry({
        runtime,
        request,
        gzipFilePath,
        logger,
        state
      });
      const endpointWriters = writers.get(request.endpointOutput);

      if (result.failed) {
        counters.failed += 1;
        await endpointWriters.raw.append(failedHsmtRow(request, result));
        await endpointWriters.clean.append(failedHsmtRow(request, result));
        return result;
      }

      const row = cleanHsmtRow(request, result);
      counters.fetched += result.skipped ? 0 : 1;
      counters.skipped += result.skipped ? 1 : 0;
      await endpointWriters.raw.append(row);
      await endpointWriters.clean.append(row);

      if (!result.skipped) {
        await gzipChunkLogger.add({
          id: request.notifyNo,
          notifyNo: request.notifyNo,
          group: request.groupLabel,
          filePath: result.filePath,
          bytes: result.bytes,
          source: `hsmt-${request.endpointKey}`
        });
      }

      if ((index + 1) % 25 === 0 || index + 1 === requests.length) {
        console.log(`Fetched HSMT ${group.label} ${index + 1}/${requests.length}`);
      }
      return result;
    }, {
      minTime: REQUEST_DELAY_MS,
      initialConcurrency: Math.max(1, CONCURRENCY_PER_GROUP - 1),
      stableSuccesses: ADAPTIVE_STABLE_SUCCESSES,
      shortCooldownMs: ADAPTIVE_SHORT_COOLDOWN_MS,
      isFailureResult: (result) => Boolean(result?.failed),
      onAdjustment: (event) => {
        console.log(`Adaptive HSMT ${group.label}: ${event.type} concurrency ${event.previousConcurrency}->${event.concurrency}`);
      }
    });
    await gzipChunkLogger.flush(`hsmt-${group.label}-complete`);
  } catch (error) {
    await gzipChunkLogger.flush(`hsmt-${group.label}-failed`);
    throw error;
  }
}

export async function fetchHsmtGzip() {
  const logger = await createJobLogFile("hsmt-gzip", FLOW_LOG_CONTEXTS.hsmtGzip);
  const startedAt = logger.startedAt;
  let writers;

  try {
    const runtime = await readOrCreateRuntimeToken();
    const groups = getEnabledHsmtEndpointGroups(SCAN_CONFIG.hsmtEnabledGroups);
    if (groups.length === 0) {
      throw new Error("HSMT flow has no enabled groups. Set HSMT_ENABLED_GROUPS=detail,ttc-ldt,ttc-vk-adb.");
    }

    await logger.info("hsmt job started", {
      endpoints: HSMT_ENDPOINT_URLS,
      enabledGroups: groups.map((group) => group.label),
      forceRefresh: FORCE_REFRESH,
      groupParallelism: GROUP_PARALLELISM,
      concurrencyPerGroup: CONCURRENCY_PER_GROUP,
      requestDelayMs: REQUEST_DELAY_MS
    });
    console.log(`Fetching HSMT gzip groups=${groups.map((group) => group.label).join(",")} concurrencyPerGroup=${CONCURRENCY_PER_GROUP} delayMs=${REQUEST_DELAY_MS}`);

    const filteredRows = await loadFilteredRows(logger);
    const loadedGroups = [];
    const totals = {
      inputRows: 0,
      uniqueNotifyNos: 0,
      missingNotifyNo: 0,
      fetched: 0,
      skipped: 0,
      failed: 0
    };
    const groupSummaries = {};

    for (const group of groups) {
      const built = await loadGroupRequests(group, filteredRows, logger);
      loadedGroups.push({ group, requests: built.requests });
      totals.inputRows += built.inputRows;
      totals.uniqueNotifyNos += built.uniqueNotifyNos;
      totals.missingNotifyNo += built.missingNotifyNo.length;
      groupSummaries[group.label] = {
        sourceFile: OUTPUT_PATHS.filteredOutputFile,
        endpointKey: group.endpointKey,
        endpointOutput: group.endpointOutput,
        inputRows: built.inputRows,
        uniqueNotifyNos: built.uniqueNotifyNos,
        missingNotifyNo: built.missingNotifyNo.length,
        fetched: 0,
        skipped: 0,
        failed: 0
      };
    }

    writers = await prepareOutputWriters();
    await runWithConcurrency(loadedGroups, GROUP_PARALLELISM, async ({ group, requests }) => {
      const counters = groupSummaries[group.label];
      await processGroup({
        group,
        requests,
        runtime,
        writers,
        logger,
        counters
      });
      totals.fetched += counters.fetched;
      totals.skipped += counters.skipped;
      totals.failed += counters.failed;
    });

    const output = await finishOutputWriters(writers);
    writers = null;
    const speed = durationSummary(startedAt);
    const manifest = {
      generatedAt: speed.finishedAt,
      mode: "hsmt-notify-no-gzip-download-raw-extract-and-clean",
      config: {
        enabledGroups: groups.map((group) => group.label),
        forceRefresh: FORCE_REFRESH,
        groupParallelism: GROUP_PARALLELISM,
        concurrencyPerGroup: CONCURRENCY_PER_GROUP,
        requestDelayMs: REQUEST_DELAY_MS,
        maxAttempts: MAX_ATTEMPTS,
        cooldownEveryFailures: COOLDOWN_EVERY_FAILURES,
        cooldownMs: COOLDOWN_MS
      },
      paths: {
        gzipDir: OUTPUT_PATHS.hsmtGzipDir,
        rawDir: OUTPUT_PATHS.hsmtRawDir,
        cleanDir: OUTPUT_PATHS.hsmtCleanDir,
        tbmcgttCleanFile: output["tbmcgtt-hsmt"].clean.outputFile,
        tbmtCleanFile: output["tbmt-hsmt"].clean.outputFile
      },
      endpoints: HSMT_ENDPOINT_URLS,
      groups: groupSummaries,
      totals,
      output,
      speed
    };
    await writeJson(MANIFEST_FILE, manifest);
    await logger.info("hsmt job finished", manifest);
    const summary = {
      logFile: logger.filePath,
      manifestFile: MANIFEST_FILE,
      ...manifest
    };
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    if (writers) {
      await abortOutputWriters(writers);
    }
    const speed = durationSummary(startedAt);
    await logger.error("hsmt job failed", {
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
  fetchHsmtGzip()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      console.error(`HSMT gzip failed: ${error.message}`);
      process.exitCode = 1;
    });
}
