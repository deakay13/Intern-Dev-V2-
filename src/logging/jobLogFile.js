import fs from "fs/promises";
import { join } from "path";
import { OUTPUT_PATHS } from "../config/appConfig.js";
import { writeJobResultToDb } from "./dbLogWriter.js";

function stamp(value = new Date()) {
  return value.toISOString().replace(/[:.]/g, "-");
}

export async function createJobLogFile(jobName, flowContext = null) {
  await fs.mkdir(OUTPUT_PATHS.logDir, { recursive: true });
  const startedAt = new Date();
  const filePath = join(OUTPUT_PATHS.logDir, `${jobName}-${stamp(startedAt)}.log`);

  async function writeLine(level, message, data = undefined) {
    const payload = data === undefined ? "" : ` ${JSON.stringify(data)}`;
    await fs.appendFile(filePath, `[${new Date().toISOString()}] ${level} ${message}${payload}\n`, "utf-8");
  }

  const logger = {
    filePath,
    startedAt,
    flowContext,
    info: (message, data) => writeLine("INFO", message, data),
    warn: (message, data) => writeLine("WARN", message, data),
    error: (message, data) => writeLine("ERROR", message, data),
    result: (message, data) => writeLine("RESULT", message, data)
  };

  if (flowContext) {
    await logger.info("flow log created", flowContext);
  }

  return logger;
}

export function durationSummary(startedAt, finishedAt = new Date()) {
  const durationMs = finishedAt.getTime() - startedAt.getTime();
  return {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs,
    durationSeconds: Number((durationMs / 1000).toFixed(3)),
    durationMinutes: Number((durationMs / 60000).toFixed(3))
  };
}

export function errorSummary(error) {
  const cause = error?.cause;
  const summary = {
    name: error?.name ?? "Error",
    message: error?.message ?? String(error),
    code: error?.code ?? cause?.code ?? null,
    statusCode: error?.statusCode ?? null,
    retryable: Boolean(error?.retryable)
  };
  if (cause) {
    summary.causeName = cause.name ?? null;
    summary.causeMessage = cause.message ?? null;
  }
  return summary;
}

export async function writeJobResult(logger, status, summary = {}) {
  const payload = {
    status,
    logFile: logger.filePath,
    ...(logger.flowContext ? { flow: logger.flowContext } : {}),
    ...summary
  };
  await logger.result("job result", payload);
  try {
    await writeJobResultToDb({ logger, status, payload });
  } catch (error) {
    await logger.warn("db log write skipped", errorSummary(error));
  }
}

function fileNameFromPath(filePath) {
  return filePath ? String(filePath).split(/[\\/]/).pop() : null;
}

function normalizeGzipLogItem(entry) {
  const id = entry?.id ?? entry?.recordKey ?? entry?.notifyNo ?? entry?.pageNumber ?? entry?.contractId ?? null;
  const fileName = entry?.fileName ?? fileNameFromPath(entry?.filePath);
  return {
    id: id === null || id === undefined ? null : String(id),
    fileName,
    filePath: entry?.filePath ?? null,
    bytes: entry?.bytes ?? null,
    source: entry?.source ?? null,
    group: entry?.group ?? null
  };
}

export function createGzipChunkLogger(logger, {
  flow,
  chunkSize = 25
} = {}) {
  const state = {
    items: [],
    chunkIndex: 0,
    chain: Promise.resolve()
  };

  async function flushNow(reason) {
    if (state.items.length === 0) {
      return;
    }
    state.chunkIndex += 1;
    const items = state.items.splice(0, state.items.length);
    const ids = items.map((item) => item.id).filter(Boolean);
    await logger.info("gzip download chunk", {
      flow,
      chunkIndex: state.chunkIndex,
      reason,
      totalGzipInChunk: items.length,
      lines: [
        `Tong so gzip trong chunk do: ${items.length}`,
        ...items.map((item) => `ID:${item.id ?? "UNKNOWN"} file:${item.fileName ?? "UNKNOWN"}`)
      ],
      ids,
      items
    });
  }

  return {
    add(entry) {
      const item = normalizeGzipLogItem(entry);
      state.chain = state.chain.then(async () => {
        state.items.push(item);
        if (state.items.length >= chunkSize) {
          await flushNow("chunk-full");
        }
      });
      return state.chain;
    },
    flush(reason = "final") {
      state.chain = state.chain.then(() => flushNow(reason));
      return state.chain;
    }
  };
}
