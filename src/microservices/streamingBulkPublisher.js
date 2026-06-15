import fs from "fs/promises";
import { join } from "path";
import { MICROSERVICES_CONFIG, OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import {
  createJobLogFile,
  durationSummary,
  writeJobResult
} from "../logging/jobLogFile.js";
import { createTerminalProgress } from "../logging/terminalProgress.js";
import { getDetailApiGroup, getDetailApiGroupKey } from "../scan/detailApiGroups.js";
import {
  buildExistingRecordIndex,
  dedupeRecords,
  fetchGzipPageWithResume,
  groupRecordsByDetailApi,
  hasSmartSearchRecordChanged,
  mergeIncrementalRecords
} from "../scan/fetchBulkGzip.js";
import { getRecordKey, readRecordsFile, runWithConcurrency, safeGroupFileName, writeNdjson } from "../scan/gzipSupport.js";
import {
  assertStreamingTopology,
  closeRabbitMq,
  connectRabbitMq,
  publishJsonTask,
  purgeStreamingQueues,
  STREAMING_ROUTING_KEYS
} from "./rabbitMqClient.js";
import { readRuntimeTokenFromRedis } from "./runtimeTokenStore.js";

const PAGE_START = SCAN_CONFIG.pageStart;
const PAGE_END = SCAN_CONFIG.pageEnd;
const FORCE_REFRESH = SCAN_CONFIG.forceRefresh;
const PAGE_BATCH_SIZE = MICROSERVICES_CONFIG.streaming.publishPageBatchSize;

function createRunId() {
  return MICROSERVICES_CONFIG.streaming.runId || `stream-${new Date().toISOString().replace(/[:.]/g, "-")}`;
}

function taskBase({ runId, pageNumber, record, index }) {
  return {
    type: "task",
    runId,
    pageNumber,
    recordIndex: index,
    recordKey: getRecordKey(record),
    notifyNo: record?.notifyNo ?? null,
    publishedAt: new Date().toISOString()
  };
}

function detailGroupLabel(record) {
  const groupKey = getDetailApiGroupKey(record?.bidForm);
  return getDetailApiGroup(groupKey)?.label ?? null;
}

export function filterNewPageRecords(pageResult, seenRecordIndex, counters) {
  const records = [];
  for (const record of pageResult.records) {
    const key = getRecordKey(record);
    const existingRecord = key ? seenRecordIndex.get(key) : null;
    if (existingRecord && !hasSmartSearchRecordChanged(existingRecord, record)) {
      counters.duplicateTasksSkipped += 1;
      continue;
    }
    if (key) {
      seenRecordIndex.set(key, record);
    }
    records.push(record);
  }
  return { ...pageResult, records };
}

async function readExistingFilteredRecords() {
  try {
    return await readRecordsFile(OUTPUT_PATHS.filteredOutputFile);
  } catch {
    return [];
  }
}

export function createSeenRecordKeys(existingRecords) {
  if (SCAN_CONFIG.mergeMode !== "incremental") {
    return new Map();
  }
  return buildExistingRecordIndex(existingRecords);
}

export function buildFinalFilteredRecords(existingRecords, crawledRecords) {
  if (SCAN_CONFIG.mergeMode !== "incremental") {
    const { unique, duplicateRows } = dedupeRecords(crawledRecords);
    return {
      records: unique,
      merge: {
        mode: "replace",
        mergePolicy: "replace",
        existingRecords: 0,
        crawledRecords: crawledRecords.length,
        duplicateInCrawl: duplicateRows,
        duplicateExistingSkipped: 0,
        newRecords: unique.length,
        finalRecords: unique.length
      }
    };
  }

  const { records, summary } = mergeIncrementalRecords(existingRecords, crawledRecords);
  return { records, merge: summary };
}

function publishRecordTasks(channel, { runId, pageNumber, record, index }) {
  const base = taskBase({ runId, pageNumber, record, index });
  const groupLabel = detailGroupLabel(record);

  publishJsonTask(channel, STREAMING_ROUTING_KEYS.detail, {
    ...base,
    worker: "detail",
    groupLabel,
    record
  });

  publishJsonTask(channel, STREAMING_ROUTING_KEYS.contractorResult, {
    ...base,
    worker: "contractorResult",
    groupLabel,
    record
  });

  publishJsonTask(channel, STREAMING_ROUTING_KEYS.hoso, {
    ...base,
    worker: "hoso",
    record
  });
}

function publishDoneMessages(channel, runId, stats) {
  const rootWorkers = ["detail", "contractorResult", "hoso"];
  for (const worker of rootWorkers) {
    const routingKey = STREAMING_ROUTING_KEYS[worker];
    publishJsonTask(channel, routingKey, {
      type: "done",
      worker,
      runId,
      stats,
      publishedAt: new Date().toISOString()
    });
  }
}

async function writeDetailInputFiles(records) {
  const groups = groupRecordsByDetailApi(records);
  await fs.rm(OUTPUT_PATHS.byBidFormDir, { recursive: true, force: true });
  await fs.mkdir(OUTPUT_PATHS.byBidFormDir, { recursive: true });

  const summary = [];
  for (const [groupKey, rows] of Array.from(groups.entries()).sort(([left], [right]) => left.localeCompare(right))) {
    const group = getDetailApiGroup(groupKey);
    const fileName = group?.fileName ?? `${safeGroupFileName(groupKey)}.ndjson`;
    const filePath = join(OUTPUT_PATHS.byBidFormDir, fileName);
    await writeNdjson(filePath, rows);
    summary.push({
      groupKey,
      label: group?.label ?? groupKey,
      rows: rows.length,
      filePath
    });
  }
  return summary;
}

async function publishPageBatch(channel, runId, pageResults, counters, progress) {
  const sortedPageResults = [...pageResults].sort((left, right) => left.pageNumber - right.pageNumber);
  let batchRecords = 0;

  for (const pageResult of sortedPageResults) {
    pageResult.records.forEach((record, index) => {
      publishRecordTasks(channel, {
        runId,
        pageNumber: pageResult.pageNumber,
        record,
        index
      });
    });
    counters.pages += 1;
    counters.records += pageResult.records.length;
    counters.detailTasks += pageResult.records.length;
    counters.contractorResultTasks += pageResult.records.length;
    counters.hosoTasks += pageResult.records.length;
    batchRecords += pageResult.records.length;
  }

  counters.batches += 1;
  const firstPage = sortedPageResults[0]?.pageNumber ?? null;
  const lastPage = sortedPageResults.at(-1)?.pageNumber ?? null;
  progress?.update(
    `batch=${counters.batches} pages=${counters.pages} records=${counters.records} last=${firstPage}-${lastPage}`
  );
}

export async function publishStreamingBulkTasks() {
  const logger = await createJobLogFile("streaming-bulk-publisher", FLOW_LOG_CONTEXTS.smartSearchGzip);
  const startedAt = logger.startedAt;
  const runId = createRunId();
  const progress = createTerminalProgress("[Luồng 2 bulk]");
  let rabbit = null;

  try {
    const { runtime, source: tokenSource } = await readRuntimeTokenFromRedis();
    rabbit = await connectRabbitMq();
    await assertStreamingTopology(rabbit.channel);
    if (MICROSERVICES_CONFIG.streaming.purgeQueuesOnStart) {
      await purgeStreamingQueues(rabbit.channel);
    }

    await logger.info("streaming bulk publisher started", {
      runId,
      pageStart: PAGE_START,
      pageEnd: PAGE_END,
      pageBatchSize: PAGE_BATCH_SIZE,
      forceRefresh: FORCE_REFRESH,
      tokenSource,
      purgeQueuesOnStart: MICROSERVICES_CONFIG.streaming.purgeQueuesOnStart
    });

    const firstPage = await fetchGzipPageWithResume(runtime, PAGE_START, { forceRefresh: FORCE_REFRESH });
    const detectedTotalPages = Number.isInteger(firstPage.pageJson?.page?.totalPages)
      ? firstPage.pageJson.page.totalPages
      : PAGE_END + 1;
    const effectivePageEnd = Math.min(PAGE_END, Math.max(PAGE_START, detectedTotalPages - 1));
    const pages = Array.from(
      { length: Math.max(0, effectivePageEnd - PAGE_START) },
      (_, index) => PAGE_START + index + 1
    );
    const existingRecords = await readExistingFilteredRecords();
    const seenRecordKeys = createSeenRecordKeys(existingRecords);
    const counters = {
      batches: 0,
      pages: 0,
      records: 0,
      duplicateTasksSkipped: 0,
      detailTasks: 0,
      contractorResultTasks: 0,
      hosoTasks: 0,
      hsmtTasks: 0
    };
    const firstPageForPublish = filterNewPageRecords(firstPage, seenRecordKeys, counters);
    const allCrawledRecords = [...firstPage.records];
    const pendingPageResults = [firstPageForPublish];

    let offset = 0;
    while (offset < pages.length) {
      const pageSlots = Math.max(1, PAGE_BATCH_SIZE - pendingPageResults.length);
      const batch = pages.slice(offset, offset + pageSlots);
      offset += batch.length;

      const results = await runWithConcurrency(batch, Math.min(batch.length, pageSlots), (pageNumber) =>
        fetchGzipPageWithResume(runtime, pageNumber, { forceRefresh: FORCE_REFRESH })
      );
      for (const result of results.sort((left, right) => left.pageNumber - right.pageNumber)) {
        const pageForPublish = filterNewPageRecords(result, seenRecordKeys, counters);
        allCrawledRecords.push(...result.records);
        pendingPageResults.push(pageForPublish);
      }

      if (pendingPageResults.length >= PAGE_BATCH_SIZE) {
        await publishPageBatch(rabbit.channel, runId, pendingPageResults.splice(0, pendingPageResults.length), counters, progress);
      }
    }

    if (pendingPageResults.length > 0) {
      await publishPageBatch(rabbit.channel, runId, pendingPageResults, counters, progress);
    }

    const finalFiltered = buildFinalFilteredRecords(existingRecords, allCrawledRecords);
    await writeNdjson(OUTPUT_PATHS.filteredOutputFile, finalFiltered.records);
    const detailInputFiles = await writeDetailInputFiles(finalFiltered.records);
    publishDoneMessages(rabbit.channel, runId, counters);

    const summary = {
      runId,
      ...counters,
      existingRecords: existingRecords.length,
      uniqueRecords: finalFiltered.records.length,
      mergeMode: SCAN_CONFIG.mergeMode,
      merge: finalFiltered.merge,
      filteredOutputFile: OUTPUT_PATHS.filteredOutputFile,
      detailInputFiles,
      speed: durationSummary(startedAt)
    };
    progress.finish(`done batches=${summary.batches} pages=${summary.pages} records=${summary.records} duplicated=${summary.duplicateTasksSkipped}`);
    await logger.info("streaming bulk publisher finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    progress.finish(`failed ${error.message}`);
    await logger.error("streaming bulk publisher failed", {
      runId,
      error: { message: error.message, code: error.code ?? null },
      speed: durationSummary(startedAt)
    });
    await writeJobResult(logger, "failed", {
      runId,
      error: { message: error.message, code: error.code ?? null },
      speed: durationSummary(startedAt)
    });
    throw error;
  } finally {
    if (rabbit) {
      await closeRabbitMq(rabbit.connection, rabbit.channel);
    }
  }
}

if (process.argv[1]?.endsWith("streamingBulkPublisher.js")) {
  publishStreamingBulkTasks()
    .then((summary) => {
      console.log(`Streaming bulk publisher finished runId=${summary.runId}, records=${summary.records}`);
    })
    .catch((error) => {
      console.error(`Streaming bulk publisher failed: ${error.message}`);
      process.exitCode = 1;
    });
}
