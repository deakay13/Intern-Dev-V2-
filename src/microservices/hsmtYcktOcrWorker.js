import { MICROSERVICES_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import {
  checkHsmtYcktOcrDependencies,
  processHsmtYcktOcrTask,
  recordHsmtYcktOcrFailure
} from "../scan/hsmtYcktOcr.js";
import {
  assertStreamingTopology,
  closeRabbitMq,
  connectRabbitMq,
  parseJsonMessage
} from "./rabbitMqClient.js";

function expectedTaskCount(doneMessage) {
  return Number(doneMessage?.stats?.publishedOcrTasks ?? 0);
}

function progressText(counters, expectedTasks, status = "running") {
  const total = expectedTasks === null ? "?" : expectedTasks;
  return `${status} processed=${counters.processed}/${total} success=${counters.succeeded} failed=${counters.failed}`;
}

export async function runHsmtYcktOcrWorker({
  connectFn = connectRabbitMq,
  assertTopologyFn = assertStreamingTopology,
  checkDependenciesFn = checkHsmtYcktOcrDependencies,
  processTaskFn = processHsmtYcktOcrTask,
  recordFailureFn = recordHsmtYcktOcrFailure,
  stopOnDone = MICROSERVICES_CONFIG.streaming.workerStopOnDone
} = {}) {
  const queueName = MICROSERVICES_CONFIG.rabbitMq.queues.hsmtOcrTasks;
  const logger = await createJobLogFile("hsmt-yckt-ocr-worker", FLOW_LOG_CONTEXTS.hsmtYcktOcr);
  const startedAt = logger.startedAt;
  const counters = {
    received: 0,
    processed: 0,
    succeeded: 0,
    failed: 0,
    doneMessages: 0
  };
  let rabbit = null;
  let consumerTag = null;
  let expectedTasks = null;
  let resolveConsumer = null;

  function maybeResolveConsumer() {
    if (!stopOnDone || expectedTasks === null) {
      return;
    }
    if (counters.processed >= expectedTasks) {
      resolveConsumer?.();
    }
  }

  try {
    await checkDependenciesFn();
    rabbit = await connectFn();
    await rabbit.channel.prefetch(MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.hsmtOcr);
    await assertTopologyFn(rabbit.channel);
    await logger.info("hsmt yckt ocr worker started", {
      queueName,
      prefetch: MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.hsmtOcr,
      stopOnDone
    });

    await new Promise((resolve, reject) => {
      resolveConsumer = resolve;
      rabbit.channel.consume(queueName, async (message) => {
        if (!message) {
          return;
        }
        let task = null;
        try {
          task = parseJsonMessage(message);
          counters.received += 1;

          if (task.type === "done") {
            counters.doneMessages += 1;
            expectedTasks = expectedTaskCount(task);
            rabbit.channel.ack(message);
            await logger.info("hsmt yckt ocr worker received done", {
              runId: task.runId,
              expectedTasks,
              counters
            });
            console.log(`[hsmt-ocr-worker] ${progressText(counters, expectedTasks, "draining")}`);
            maybeResolveConsumer();
            return;
          }

          const result = await processTaskFn({ task });
          counters.processed += 1;
          if (result.ok) {
            counters.succeeded += 1;
          } else {
            counters.failed += 1;
          }
          rabbit.channel.ack(message);
          console.log(`[hsmt-ocr-worker] ${progressText(counters, expectedTasks)}`);
          maybeResolveConsumer();
        } catch (error) {
          try {
            await recordFailureFn(task ?? {}, error);
            counters.processed += 1;
            counters.failed += 1;
            rabbit.channel.ack(message);
            maybeResolveConsumer();
          } catch (failureError) {
            rabbit.channel.nack(message, false, false);
            reject(failureError);
          }
        }
      }).then((consumer) => {
        consumerTag = consumer.consumerTag;
      }).catch(reject);
    });

    const summary = {
      queueName,
      expectedTasks,
      counters,
      speed: durationSummary(startedAt)
    };
    await writeJobResult(logger, counters.failed > 0 ? "partial" : "success", summary);
    return summary;
  } catch (error) {
    const summary = {
      queueName,
      counters,
      speed: durationSummary(startedAt),
      error: errorSummary(error)
    };
    await writeJobResult(logger, "failed", summary);
    throw error;
  } finally {
    if (rabbit) {
      if (consumerTag) {
        await rabbit.channel.cancel(consumerTag).catch(() => {});
      }
      await closeRabbitMq(rabbit.connection, rabbit.channel);
    }
  }
}

if (process.argv[1]?.endsWith("hsmtYcktOcrWorker.js")) {
  runHsmtYcktOcrWorker()
    .then((summary) => {
      console.log(`HSMT YCKT OCR worker finished: processed=${summary.counters.processed}`);
    })
    .catch((error) => {
      console.error(`HSMT YCKT OCR worker failed: ${error.message}`);
      process.exitCode = 1;
    });
}
