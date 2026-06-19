import { MICROSERVICES_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import {
  createJobLogFile,
  durationSummary,
  writeJobResult
} from "../logging/jobLogFile.js";
import { createTerminalProgress } from "../logging/terminalProgress.js";
import { fetchContractorResultTask } from "../scan/detailContractorResultFetcher.js";
import { fetchDetailTask } from "../scan/fetchDetailGzip.js";
import { fetchContractPoTask } from "../scan/fetchHoSoGzip.js";
import { fetchHsmtRequestBatch } from "../scan/fetchHsmtGzip.js";
import { mergeDetailRawRows } from "../scan/fetchHsmtGzip.js";
import {
  buildHsmtRequests,
  getHsmtEndpointGroupByLabel,
  pickHsmtSourceFields
} from "../scan/hsmtPayloadBuilder.js";
import {
  assertStreamingTopology,
  closeRabbitMq,
  connectRabbitMq,
  parseJsonMessage,
  publishJsonTask,
  STREAMING_ROUTING_KEYS,
  STREAMING_QUEUE_BY_WORKER
} from "./rabbitMqClient.js";
import { readRuntimeTokenFromRedis } from "./runtimeTokenStore.js";

const WORKER_CONTEXTS = {
  detail: FLOW_LOG_CONTEXTS.detailGzip,
  contractorResult: FLOW_LOG_CONTEXTS.contractorResultGzip,
  hoso: FLOW_LOG_CONTEXTS.contractPoGzip,
  hsmt: FLOW_LOG_CONTEXTS.hsmtGzip
};

function workerTypeFromArgs() {
  const index = process.argv.indexOf("--type");
  return normalizeWorkerType(index >= 0 ? process.argv[index + 1] : process.argv[2]);
}

function normalizeWorkerType(value) {
  if (value === "contractor-result") {
    return "contractorResult";
  }
  return value;
}

function taskLabel(task) {
  if (Array.isArray(task.records)) {
    return `batch-${task.batchNumber ?? "unknown"}:${task.records.length}`;
  }
  return task.notifyNo ?? task.recordKey ?? `${task.pageNumber}:${task.recordIndex}`;
}

function expectedTaskCount(workerType, stats = {}) {
  if (workerType === "detail") {
    return Number(stats.detailTasks ?? 0);
  }
  if (workerType === "contractorResult") {
    return Number(stats.contractorResultTasks ?? 0);
  }
  if (workerType === "hoso") {
    return Number(stats.hosoTasks ?? 0);
  }
  if (workerType === "hsmt") {
    return Number(stats.publishedHsmtTasks ?? stats.hsmtTasks ?? 0);
  }
  return 0;
}

function workerPrefetch(workerType) {
  return MICROSERVICES_CONFIG.rabbitMq.workerPrefetch?.[workerType]
    ?? MICROSERVICES_CONFIG.rabbitMq.prefetch;
}

function buildHsmtBatchItem(task, detailResult) {
  const detailJson = detailResult?.detailJson;
  const detailFields = detailJson
    ? {
      ...pickHsmtSourceFields(detailJson),
      isMultiLot: detailJson?.isMultiLot ?? detailJson?.bidoBidStatusDTO?.isMultiLot ?? null
    }
    : null;
  const detailRawRow = detailResult?.detailJson
    ? { ...detailFields, notifyNo: task.record?.notifyNo }
    : null;
  return {
    pageNumber: task.pageNumber ?? null,
    recordIndex: task.recordIndex ?? null,
    recordKey: task.recordKey ?? null,
    notifyNo: task.notifyNo ?? task.record?.notifyNo ?? null,
    groupLabel: task.groupLabel ?? null,
    detailFilePath: detailResult?.filePath ?? null,
    record: task.record,
    detailRawRow
  };
}

function buildHsmtBatchRequests(task) {
  const items = Array.isArray(task.records) ? task.records : [task];
  const rowsByGroup = new Map();

  for (const item of items) {
    const group = getHsmtEndpointGroupByLabel(item.groupLabel);
    if (!group) {
      continue;
    }
    if (!rowsByGroup.has(group.label)) {
      rowsByGroup.set(group.label, {
        group,
        sourceRows: [],
        detailRawRows: []
      });
    }
    const bucket = rowsByGroup.get(group.label);
    if (item.record) {
      bucket.sourceRows.push(item.record);
    }
    if (item.detailRawRow) {
      bucket.detailRawRows.push(item.detailRawRow);
    }
  }

  const requests = [];
  const missingNotifyNo = [];
  for (const { group, sourceRows, detailRawRows } of rowsByGroup.values()) {
    const built = buildHsmtRequests(mergeDetailRawRows(sourceRows, detailRawRows), group);
    requests.push(...built.requests);
    missingNotifyNo.push(...built.missingNotifyNo);
  }

  return {
    requests,
    missingNotifyNo,
    inputRows: items.length
  };
}

async function runDetailTask(runtime, task, logger) {
  return fetchDetailTask(runtime, task.record, {
    index: task.recordIndex ?? 0,
    logger,
    includeDetailJson: true
  });
}

async function runContractorResultTask(runtime, task, logger) {
  return fetchContractorResultTask(runtime, task.record, {
    index: task.recordIndex ?? 0,
    logger
  });
}

async function runHosoTask(runtime, task, logger) {
  return fetchContractPoTask(runtime, task.record, { logger });
}

async function runHsmtTask(runtime, task, logger) {
  const built = buildHsmtBatchRequests(task);
  const batchRecordCount = Array.isArray(task.records) ? task.records.length : 1;
  if (built.requests.length === 0) {
    return {
      skipped: true,
      reason: "empty-hsmt-batch",
      batchNumber: task.batchNumber ?? null,
      processedCount: batchRecordCount,
      skippedCount: batchRecordCount,
      succeededCount: 0,
      failedCount: 0
    };
  }
  const result = await fetchHsmtRequestBatch(runtime, built.requests, { logger });
  const unrequestedCount = Math.max(0, batchRecordCount - result.processedCount);
  return {
    ...result,
    processedCount: batchRecordCount,
    skippedCount: result.skippedCount + unrequestedCount
  };
}

async function runWorkerTask(workerType, runtime, task, logger) {
  if (workerType === "detail") {
    return runDetailTask(runtime, task, logger);
  }
  if (workerType === "contractorResult") {
    return runContractorResultTask(runtime, task, logger);
  }
  if (workerType === "hoso") {
    return runHosoTask(runtime, task, logger);
  }
  if (workerType === "hsmt") {
    return runHsmtTask(runtime, task, logger);
  }
  throw new Error(`Unsupported streaming worker type: ${workerType}`);
}

export async function runStreamingWorker(workerType) {
  const queueName = STREAMING_QUEUE_BY_WORKER[workerType];
  if (!queueName || !WORKER_CONTEXTS[workerType]) {
    throw new Error(`Unsupported streaming worker type: ${workerType}`);
  }

  const logger = await createJobLogFile(`streaming-${workerType}-worker`, WORKER_CONTEXTS[workerType]);
  const progress = createTerminalProgress(`[${workerType} worker]`);
  const startedAt = logger.startedAt;
  const counters = {
    received: 0,
    processed: 0,
    succeeded: 0,
    skipped: 0,
    failed: 0,
    publishedHsmtTasks: 0,
    publishedHsmtBatches: 0,
    doneMessages: 0
  };
  let rabbit = null;
  let consumerTag = null;
  let expectedTasks = null;
  let doneStats = null;
  let hsmtDonePublished = false;
  let hsmtBatchNumber = 0;
  const hsmtBatchBuffer = [];
  let resolveConsumer = null;
  let activeTaskHandlers = 0;

  function progressText(status = "running") {
    const total = expectedTasks === null ? "?" : expectedTasks;
    const batchInfo = counters.publishedHsmtBatches > 0
      ? ` hsmtBatches=${counters.publishedHsmtBatches}`
      : "";
    return `${status} processed=${counters.processed}/${total} success=${counters.succeeded} skipped=${counters.skipped} failed=${counters.failed}${batchInfo}`;
  }

  function addTaskResultCounters(result) {
    const processedCount = Number(result?.processedCount ?? 1);
    const failedCount = Number(result?.failedCount ?? (result?.failed ? 1 : 0));
    const skippedCount = Number(result?.skippedCount ?? (result?.skipped ? 1 : 0));
    const succeededCount = Number(result?.succeededCount ?? (
      result?.failed || result?.skipped ? 0 : 1
    ));

    counters.processed += processedCount;
    counters.failed += failedCount;
    counters.skipped += skippedCount;
    counters.succeeded += succeededCount;
  }

  async function flushHsmtBatch(reason) {
    if (workerType !== "detail" || hsmtBatchBuffer.length === 0) {
      return;
    }
    hsmtBatchNumber += 1;
    const records = hsmtBatchBuffer.splice(0, hsmtBatchBuffer.length);
    // Detail is the only worker that can enrich HSMT payloads, so it emits
    // batch tasks for Luong 5 after enough detail rows are ready.
    publishJsonTask(rabbit.channel, STREAMING_ROUTING_KEYS.hsmt, {
      type: "batch",
      worker: "hsmt",
      runId: records[0]?.runId ?? doneStats?.runId ?? null,
      producedBy: "detail",
      batchNumber: hsmtBatchNumber,
      batchSize: records.length,
      reason,
      records,
      publishedAt: new Date().toISOString()
    });
    counters.publishedHsmtTasks += records.length;
    counters.publishedHsmtBatches += 1;
  }

  async function maybePublishHsmtDone() {
    if (workerType !== "detail" || hsmtDonePublished || expectedTasks === null || counters.processed < expectedTasks) {
      return;
    }
    await flushHsmtBatch("detail-done");
    publishJsonTask(rabbit.channel, STREAMING_ROUTING_KEYS.hsmt, {
      type: "done",
      worker: "hsmt",
      runId: doneStats?.runId ?? null,
      stats: {
        ...(doneStats?.stats ?? {}),
        publishedHsmtTasks: counters.publishedHsmtTasks,
        publishedHsmtBatches: counters.publishedHsmtBatches
      },
      publishedAt: new Date().toISOString()
    });
    hsmtDonePublished = true;
  }

  async function maybeResolveConsumer() {
    if (!MICROSERVICES_CONFIG.streaming.workerStopOnDone || expectedTasks === null) {
      return;
    }
    await maybePublishHsmtDone();
    if (counters.processed >= expectedTasks && activeTaskHandlers === 0) {
      resolveConsumer?.();
    }
  }

  try {
    const { runtime, source: tokenSource } = await readRuntimeTokenFromRedis();
    rabbit = await connectRabbitMq();
    const prefetch = workerPrefetch(workerType);
    await rabbit.channel.prefetch(prefetch);
    await assertStreamingTopology(rabbit.channel);

    await logger.info("streaming worker started", {
      workerType,
      queueName,
      tokenSource,
      prefetch,
      stopOnDone: MICROSERVICES_CONFIG.streaming.workerStopOnDone
    });
    progress.update(`consuming ${queueName}`);

    await new Promise((resolve, reject) => {
      rabbit.channel.consume(queueName, async (message) => {
        if (!message) {
          return;
        }
        let task;
        let trackedTask = false;
        try {
          task = parseJsonMessage(message);
          counters.received += 1;

          if (task.type === "done") {
            counters.doneMessages += 1;
            expectedTasks = expectedTaskCount(workerType, task.stats);
            doneStats = task;
            rabbit.channel.ack(message);
            await logger.info("streaming worker received done", {
              workerType,
              runId: task.runId,
              expectedTasks,
              counters
            });
            progress.update(progressText("draining"));
            return;
          }

          activeTaskHandlers += 1;
          trackedTask = true;
          const result = await runWorkerTask(workerType, runtime, task, logger);
          addTaskResultCounters(result);

          if (workerType === "detail" && !result?.failed) {
            const group = getHsmtEndpointGroupByLabel(task.groupLabel);
            if (group) {
              hsmtBatchBuffer.push({
                ...buildHsmtBatchItem(task, result),
                runId: task.runId ?? null
              });
              if (hsmtBatchBuffer.length >= MICROSERVICES_CONFIG.streaming.detailHsmtBatchSize) {
                await flushHsmtBatch("detail-batch-size");
              }
            }
          }

          if (counters.processed % 25 === 0) {
            progress.update(progressText());
          }
          rabbit.channel.ack(message);
        } catch (error) {
          if (task?.type !== "done") {
            const failedUnits = Array.isArray(task?.records) ? task.records.length : 1;
            counters.processed += failedUnits;
            counters.failed += failedUnits;
          } else {
            counters.failed += 1;
          }
          await logger.error("streaming worker task failed", {
            workerType,
            task: task ? {
              runId: task.runId,
              label: taskLabel(task),
              pageNumber: task.pageNumber,
              recordIndex: task.recordIndex
            } : null,
            error: { message: error.message, code: error.code ?? null }
          });
          progress.update(progressText("retryable/failure-counted"));
          rabbit.channel.ack(message);
        } finally {
          if (trackedTask) {
            activeTaskHandlers -= 1;
          }
          await maybeResolveConsumer();
        }
      }).then((consumer) => {
        consumerTag = consumer.consumerTag;
        resolveConsumer = resolve;
      }).catch(reject);
    });

    if (consumerTag) {
      await rabbit.channel.cancel(consumerTag).catch(() => {});
    }

    const summary = {
      workerType,
      queueName,
      counters,
      speed: durationSummary(startedAt)
    };
    progress.finish(progressText("done"));
    await logger.info("streaming worker finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    progress.finish(`failed ${error.message}`);
    await logger.error("streaming worker failed", {
      workerType,
      queueName,
      counters,
      error: { message: error.message, code: error.code ?? null },
      speed: durationSummary(startedAt)
    });
    await writeJobResult(logger, "failed", {
      workerType,
      queueName,
      counters,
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

const workerType = workerTypeFromArgs();
if (process.argv[1]?.endsWith("streamingWorker.js")) {
  runStreamingWorker(workerType)
    .then((summary) => {
      console.log(`Streaming worker ${summary.workerType} finished: ${JSON.stringify(summary.counters)}`);
    })
    .catch((error) => {
      console.error(`Streaming worker failed: ${error.message}`);
      process.exitCode = 1;
    });
}
