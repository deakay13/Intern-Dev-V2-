import assert from "node:assert/strict";
import { test } from "node:test";
import { FLOW_LOG_CONTEXTS } from "../src/logging/flowLogContext.js";
import { createGzipChunkLogger, errorSummary, writeJobResult } from "../src/logging/jobLogFile.js";

test("writeJobResult emits normalized result payload", async () => {
  let captured = null;
  const logger = {
    filePath: "src/data/log/example.log",
    result: async (message, data) => {
      captured = { message, data };
    }
  };

  await writeJobResult(logger, "success", { rows: 10 });

  assert.equal(captured.message, "job result");
  assert.deepEqual(captured.data, {
    status: "success",
    logFile: "src/data/log/example.log",
    rows: 10
  });
});

test("writeJobResult includes flow context when logger has it", async () => {
  let captured = null;
  const logger = {
    filePath: "src/data/log/example.log",
    flowContext: {
      flowNumber: "5.1",
      flowName: "HSMT offline extract",
      script: "scan:gzip:hsmt:extract"
    },
    result: async (message, data) => {
      captured = { message, data };
    }
  };

  await writeJobResult(logger, "success", { rows: 10 });

  assert.equal(captured.message, "job result");
  assert.deepEqual(captured.data, {
    status: "success",
    logFile: "src/data/log/example.log",
    flow: logger.flowContext,
    rows: 10
  });
});

test("flow log contexts cover scheduler and every documented flow from 1 to 8", () => {
  const flowNumbers = new Set(Object.values(FLOW_LOG_CONTEXTS).map((context) => context.flowNumber));

  assert.deepEqual([...flowNumbers].sort(), ["0", "0.1", "1", "2", "3", "3.1", "3.2", "4", "4.1", "5", "5.1", "5.2", "5.3", "6", "7", "8", "8.1", "8.2"]);
  assert.equal(FLOW_LOG_CONTEXTS.scheduler.script, "scheduler:start");
  assert.equal(FLOW_LOG_CONTEXTS.logCleanup.script, "log:cleanup");
  assert.equal(FLOW_LOG_CONTEXTS.gzipCleanup.script, "data:cleanup:gzip");
  assert.equal(FLOW_LOG_CONTEXTS.hsmtExtract.script, "scan:gzip:hsmt:extract");
  assert.equal(FLOW_LOG_CONTEXTS.hsmtYcktOcr.flowNumber, "5.3");
  assert.equal(FLOW_LOG_CONTEXTS.dbMapping.flowNumber, "6");
  assert.equal(FLOW_LOG_CONTEXTS.hsmtYcktFileImport.script, "db:import:hsmt-yckt-files");
});

test("errorSummary keeps stable error fields", () => {
  const error = new Error("blocked");
  error.code = "ECONNRESET";
  error.statusCode = 429;
  error.retryable = true;

  assert.deepEqual(errorSummary(error), {
    name: "Error",
    message: "blocked",
    code: "ECONNRESET",
    statusCode: 429,
    retryable: true
  });
});

test("createGzipChunkLogger writes total and ID lines for downloaded gzip chunks", async () => {
  const entries = [];
  const logger = {
    info: async (message, data) => {
      entries.push({ message, data });
    }
  };
  const chunkLogger = createGzipChunkLogger(logger, {
    flow: "detail-test",
    chunkSize: 2
  });

  await chunkLogger.add({ id: "IB001", filePath: "src/data/json/detail/IB001.gz", bytes: 100 });
  await chunkLogger.add({ id: "IB002", filePath: "src/data/json/detail/IB002.gz", bytes: 200 });
  await chunkLogger.add({ id: "IB003", filePath: "src/data/json/detail/IB003.gz", bytes: 300 });
  await chunkLogger.flush("final");

  assert.equal(entries.length, 2);
  assert.equal(entries[0].message, "gzip download chunk");
  assert.equal(entries[0].data.totalGzipInChunk, 2);
  assert.deepEqual(entries[0].data.ids, ["IB001", "IB002"]);
  assert.deepEqual(entries[0].data.lines, [
    "Tong so gzip trong chunk do: 2",
    "ID:IB001 file:IB001.gz",
    "ID:IB002 file:IB002.gz"
  ]);
  assert.equal(entries[1].data.totalGzipInChunk, 1);
  assert.deepEqual(entries[1].data.ids, ["IB003"]);
});
