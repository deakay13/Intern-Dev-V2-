import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { MICROSERVICES_CONFIG, OUTPUT_PATHS } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import { writeNdjson } from "../scan/gzipSupport.js";
import {
  buildHsmtYcktOcrTask,
  readHsmtYcktDownloadManifest,
  selectRowsForHsmtYcktOcr
} from "../scan/hsmtYcktOcr.js";
import {
  assertStreamingTopology,
  closeRabbitMq,
  connectRabbitMq,
  publishJsonTask,
  STREAMING_ROUTING_KEYS
} from "./rabbitMqClient.js";

function parseLimit(argv = process.argv) {
  const limitArg = argv.find((item) => item.startsWith("--limit="));
  if (limitArg) {
    const parsed = Number.parseInt(limitArg.split("=")[1], 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }
  const index = argv.indexOf("--limit");
  if (index >= 0) {
    const parsed = Number.parseInt(argv[index + 1], 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function createRunId() {
  return MICROSERVICES_CONFIG.streaming.runId || `hsmt-ocr-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}`;
}

export async function publishHsmtYcktOcrTasks({
  manifestFile = join(OUTPUT_PATHS.hsmtFileDownloadDir, "yckt-download-manifest.ndjson"),
  skipFile = OUTPUT_PATHS.hsmtYcktOcrSkipsFile,
  limit = parseLimit(),
  runId = createRunId(),
  connectFn = connectRabbitMq,
  publishFn = publishJsonTask,
  assertTopologyFn = assertStreamingTopology,
  purgeQueue = MICROSERVICES_CONFIG.streaming.purgeQueuesOnStart
} = {}) {
  const logger = await createJobLogFile("hsmt-yckt-ocr-publisher", FLOW_LOG_CONTEXTS.hsmtYcktOcr);
  const startedAt = logger.startedAt;
  let rabbit = null;
  try {
    const manifestRows = await readHsmtYcktDownloadManifest(manifestFile);
    const selected = selectRowsForHsmtYcktOcr(manifestRows, { limit });
    const tasks = selected.tasks.map(({ row, index }) => buildHsmtYcktOcrTask(row, { runId, index }));

    rabbit = await connectFn();
    await assertTopologyFn(rabbit.channel);
    if (purgeQueue) {
      await rabbit.channel.purgeQueue(MICROSERVICES_CONFIG.rabbitMq.queues.hsmtOcrTasks);
    }

    for (const task of tasks) {
      publishFn(rabbit.channel, STREAMING_ROUTING_KEYS.hsmtOcr, task);
    }

    publishFn(rabbit.channel, STREAMING_ROUTING_KEYS.hsmtOcr, {
      type: "done",
      worker: "hsmtOcr",
      runId,
      stats: {
        totalManifestRows: manifestRows.length,
        publishedOcrTasks: tasks.length,
        skippedOcrTasks: selected.skips.length,
        limit
      },
      publishedAt: new Date().toISOString()
    });

    await writeNdjson(skipFile, selected.skips);
    const summary = {
      runId,
      manifestFile,
      skipFile,
      totalManifestRows: manifestRows.length,
      publishedOcrTasks: tasks.length,
      skippedOcrTasks: selected.skips.length,
      limit,
      speed: durationSummary(startedAt)
    };
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    const summary = {
      ...durationSummary(startedAt),
      error: errorSummary(error)
    };
    await writeJobResult(logger, "failed", summary);
    throw error;
  } finally {
    if (rabbit) {
      await closeRabbitMq(rabbit.connection, rabbit.channel);
    }
  }
}

if (process.argv[1]?.endsWith("publishHsmtYcktOcrTasks.js")) {
  publishHsmtYcktOcrTasks()
    .then((summary) => {
      console.log(`HSMT YCKT OCR tasks published: ${summary.publishedOcrTasks}`);
    })
    .catch((error) => {
      console.error(`HSMT YCKT OCR publish failed: ${error.message}`);
      process.exitCode = 1;
    });
}
