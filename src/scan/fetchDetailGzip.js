import fs from "fs/promises";
import { createWriteStream } from "fs";
import { once } from "events";
import { join } from "path";
import { fileURLToPath } from "url";
import { DETAIL_ENDPOINT_URLS, OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import { createJobLogFile, durationSummary } from "../logging/jobLogFile.js";
import {
  getDetailApiGroup,
  getDetailApiGroupKey,
  getDetailEndpointKey,
  getEnabledDetailApiGroups,
  normalizeBidForm
} from "./detailApiGroups.js";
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
  writeFileAtomic
} from "./gzipSupport.js";

const DETAIL_GZIP_DIR = OUTPUT_PATHS.detailGzipDir;
const DETAIL_EXTRACT_DIR = OUTPUT_PATHS.detailExtractDir;
const DETAIL_EXTRACT_MANIFEST_FILE = join(DETAIL_EXTRACT_DIR, "manifest.json");
const BY_BIDFORM_DIR = OUTPUT_PATHS.byBidFormDir;

const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const DETAIL_FORCE_REFRESH = SCAN_CONFIG.detailForceRefresh;
const DETAIL_REQUEST_DELAY_MS = Math.max(0, SCAN_CONFIG.detailRequestDelayMs);
const DETAIL_GROUP_PARALLELISM = SCAN_CONFIG.detailGroupParallelism;
const DETAIL_CONCURRENCY_PER_GROUP = SCAN_CONFIG.detailConcurrencyPerGroup;
const DETAIL_MAX_ATTEMPTS = SCAN_CONFIG.detailMaxAttempts;
const DETAIL_COOLDOWN_MS = SCAN_CONFIG.detailCooldownMs;
const DETAIL_COOLDOWN_EVERY_FAILURES = SCAN_CONFIG.detailCooldownEveryFailures;
const DETAIL_ENABLED_BID_FORMS = SCAN_CONFIG.detailEnabledBidForms
  .map(normalizeBidForm)
  .filter(Boolean);

function parseDetailJson(buffer, contentEncoding = "gzip") {
  return JSON.parse(decodeResponse(buffer, contentEncoding).toString("utf-8"));
}

async function readDetailJsonFromGzip(filePath) {
  return parseDetailJson(await fs.readFile(filePath), "gzip");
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

export function buildEndpointWithRuntimeToken(baseUrl, token) {
  const url = new URL(baseUrl);
  if (url.searchParams.has("token")) {
    url.searchParams.set("token", token ?? "");
  }
  return url.toString();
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
      timeoutMs: REQUEST_TIMEOUT_MS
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

  const decodedBuffer = response.decodedBuffer ?? decodeResponse(response.buffer, response.headers["content-encoding"]);
  const detailJson = JSON.parse(decodedBuffer.toString("utf-8"));

  const outputDir = detailGroupDir(record);
  await fs.mkdir(outputDir, { recursive: true });
  const filePath = join(outputDir, detailFileName(record, index));
  await writeFileAtomic(
    filePath,
    toGzipBuffer(response.buffer, decodedBuffer, response.headers["content-encoding"])
  );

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
  return error instanceof SyntaxError && error.message.includes("Unexpected token '<'");
}

function isCooldownSignal(error) {
  return isLikelyHtmlBlock(error) || ["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED"].includes(error.code);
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

  await logger?.warn("detail group cooldown", {
    group: state.groupLabel,
    record: detailRecordLabel(record, index),
    cooldownMs: DETAIL_COOLDOWN_MS,
    consecutiveSignals: state.consecutiveCooldownSignals,
    reason: isLikelyHtmlBlock(error) ? "html-block" : "network",
    error: errorSummary(error)
  });
  console.warn(
    `Group ${state.groupLabel} cooling down for ${Math.round(DETAIL_COOLDOWN_MS / 1000)}s after ${state.consecutiveCooldownSignals} block/network signals...`
  );
  state.consecutiveCooldownSignals = 0;
  await delay(DETAIL_COOLDOWN_MS);
  return true;
}

async function fetchDetailGzipWithResume(runtime, record, index, {
  forceRefresh = false,
  logger = null,
  groupState = null
} = {}) {
  const filePath = join(detailGroupDir(record), detailFileName(record, index));
  if (!forceRefresh && await isValidDetailGzip(filePath)) {
    const detailJson = await readDetailJsonFromGzip(filePath);
    return {
      bidForm: record?.bidForm ?? null,
      recordKey: getRecordKey(record),
      notifyNo: record?.notifyNo ?? null,
      filePath,
      skipped: true,
      detailJson
    };
  }

  let attempt = 1;
  while (true) {
    try {
      const result = await fetchDetailGzipOnce(runtime, record, index);
      if (groupState) {
        groupState.consecutiveCooldownSignals = 0;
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

export { getDetailEndpointKey };

async function readDetailApiGroupRecords(group) {
  const filePath = join(BY_BIDFORM_DIR, group.fileName);
  try {
    const records = await readJsonFile(filePath);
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

async function readEnabledDetailApiGroups() {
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

function jsonArrayItemChunk(row, hasRows) {
  return `${hasRows ? ",\n" : "\n"}${JSON.stringify(row, null, 2)}`;
}

async function createDetailExtractWriter(group) {
  await fs.mkdir(DETAIL_EXTRACT_DIR, { recursive: true });
  const outputFile = join(DETAIL_EXTRACT_DIR, group.fileName);
  const tempFile = `${outputFile}.tmp`;
  const stream = createWriteStream(tempFile, { encoding: "utf-8" });
  const state = {
    outputFile,
    tempFile,
    stream,
    hasRows: false,
    nextIndex: 0,
    pending: new Map(),
    writeChain: Promise.resolve(),
    extracted: 0
  };

  await writeStreamChunk(stream, "[");

  async function flushPendingRows() {
    while (state.pending.has(state.nextIndex)) {
      const row = state.pending.get(state.nextIndex);
      state.pending.delete(state.nextIndex);
      await writeStreamChunk(state.stream, jsonArrayItemChunk(row, state.hasRows));
      state.hasRows = true;
      state.nextIndex += 1;
      state.extracted += 1;
    }
  }

  return {
    outputFile,
    tempFile,
    append(index, row) {
      if (row === undefined) {
        return state.writeChain;
      }
      state.pending.set(index, row);
      state.writeChain = state.writeChain.then(flushPendingRows);
      return state.writeChain;
    },
    async finish() {
      await state.writeChain;
      if (state.pending.size > 0) {
        throw new Error(`Cannot finish ${group.label}: ${state.pending.size} extracted rows are out of order.`);
      }
      await writeStreamChunk(stream, state.hasRows ? "\n]\n" : "]\n");
      await closeStream(stream);
      await fs.rename(tempFile, outputFile);
      return {
        outputFile,
        extracted: state.extracted
      };
    },
    async abort() {
      stream.destroy();
      await fs.rm(tempFile, { force: true });
    }
  };
}

async function fetchDetailGroup(runtime, group, logger) {
  const groupStartedAt = new Date();
  const extractWriter = await createDetailExtractWriter(group);
  const groupState = {
    groupLabel: group.label,
    consecutiveCooldownSignals: 0
  };
  console.log(
    `Fetching group ${group.label}: records=${group.records.length}, concurrency=${DETAIL_CONCURRENCY_PER_GROUP}, requestDelayMs=${DETAIL_REQUEST_DELAY_MS}`
  );
  await logger.info("detail group started", {
    group: group.label,
    records: group.records.length,
    concurrency: DETAIL_CONCURRENCY_PER_GROUP,
    requestDelayMs: DETAIL_REQUEST_DELAY_MS
  });

  let results;
  try {
    results = await runWithConcurrency(group.records, DETAIL_CONCURRENCY_PER_GROUP, async (record, index) => {
      const result = await fetchDetailGzipWithResume(runtime, record, index, {
        forceRefresh: DETAIL_FORCE_REFRESH,
        logger,
        groupState
      });
      if (!result.failed) {
        await extractWriter.append(index, result.detailJson);
      }
      if ((index + 1) % 25 === 0 || index + 1 === group.records.length) {
        console.log(`Fetched group ${group.label} ${index + 1}/${group.records.length}`);
      }
      delete result.detailJson;
      return result;
    }, {
      minTime: DETAIL_REQUEST_DELAY_MS
    });
  } catch (error) {
    await extractWriter.abort();
    throw error;
  }
  const speed = durationSummary(groupStartedAt);
  const counters = summarizeGroupCounters(results);
  const failures = collectFailures(results);
  let extractSummary = null;
  if (failures.length === 0) {
    extractSummary = await extractWriter.finish();
  } else {
    await extractWriter.abort();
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

export async function fetchDetailGzipByBidForm() {
  const logger = await createJobLogFile("detail-gzip");
  const jobStartedAt = logger.startedAt;
  const runtime = await readOrCreateRuntimeToken();
  const groups = await readEnabledDetailApiGroups();
  const totalRecords = groups.reduce((sum, group) => sum + group.records.length, 0);
  await fs.mkdir(DETAIL_GZIP_DIR, { recursive: true });
  await fs.rm(DETAIL_EXTRACT_DIR, { recursive: true, force: true });
  await fs.mkdir(DETAIL_EXTRACT_DIR, { recursive: true });

  console.log(
    `Fetching detail gzip for ${totalRecords} records from ${groups.length} detail API files, groupParallelism=${DETAIL_GROUP_PARALLELISM}, concurrencyPerGroup=${DETAIL_CONCURRENCY_PER_GROUP}, forceRefresh=${DETAIL_FORCE_REFRESH}, requestDelayMs=${DETAIL_REQUEST_DELAY_MS}...`
  );
  await logger.info("detail job started", {
    totalRecords,
    groups: summarizeDetailGroups(groups),
    config: {
      groupParallelism: DETAIL_GROUP_PARALLELISM,
      concurrencyPerGroup: DETAIL_CONCURRENCY_PER_GROUP,
      forceRefresh: DETAIL_FORCE_REFRESH,
      requestDelayMs: DETAIL_REQUEST_DELAY_MS,
      requestTimeoutMs: REQUEST_TIMEOUT_MS,
      retryDelayMs: RETRY_DELAY_MS,
      maxAttempts: DETAIL_MAX_ATTEMPTS,
      cooldownMs: DETAIL_COOLDOWN_MS,
      cooldownEveryFailures: DETAIL_COOLDOWN_EVERY_FAILURES
    }
  });

  const groupResults = await runWithConcurrency(
    groups,
    Math.min(DETAIL_GROUP_PARALLELISM, groups.length),
    (group) => fetchDetailGroup(runtime, group, logger)
  );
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
    mode: "download-and-stream-extract",
    inputDir: DETAIL_GZIP_DIR,
    outputDir: DETAIL_EXTRACT_DIR,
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
  await fs.writeFile(DETAIL_EXTRACT_MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");

  return {
    logFile: logger.filePath,
    inputDir: BY_BIDFORM_DIR,
    inputFiles: groups.map((group) => group.fileName),
    enabledBidForms: groups.flatMap((group) => group.bidForms),
    recordsRead: totalRecords,
    detailRecords: totalRecords,
    groupParallelism: DETAIL_GROUP_PARALLELISM,
    concurrencyPerGroup: DETAIL_CONCURRENCY_PER_GROUP,
    forceRefresh: DETAIL_FORCE_REFRESH,
    requestDelayMs: DETAIL_REQUEST_DELAY_MS,
    detailGzipDir: DETAIL_GZIP_DIR,
    detailExtractDir: DETAIL_EXTRACT_DIR,
    manifestFile: DETAIL_EXTRACT_MANIFEST_FILE,
    speed: jobSpeed,
    totals,
    groups: summarizeDetailGroups(groups),
    groupResults
  };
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
