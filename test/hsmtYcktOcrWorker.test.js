import assert from "node:assert/strict";
import { test } from "node:test";
import { runHsmtYcktOcrWorker } from "../src/microservices/hsmtYcktOcrWorker.js";

function message(payload) {
  return {
    content: Buffer.from(JSON.stringify(payload))
  };
}

function fakeRabbit(messages) {
  const acked = [];
  const nacked = [];
  const channel = {
    ack(message) {
      acked.push(JSON.parse(message.content.toString("utf-8")));
    },
    nack(message) {
      nacked.push(JSON.parse(message.content.toString("utf-8")));
    },
    async prefetch() {},
    consume(_queueName, callback) {
      setImmediate(async () => {
        for (const item of messages) {
          await callback(item);
        }
      });
      return Promise.resolve({ consumerTag: "consumer-1" });
    },
    async cancel() {},
    async close() {}
  };
  return {
    acked,
    nacked,
    connection: { close: async () => {} },
    channel
  };
}

test("runHsmtYcktOcrWorker processes OCR task, acks messages, and stops on done", async () => {
  const rabbit = fakeRabbit([
    message({ type: "hsmt-yckt-ocr", fileId: "file-1", selectedPdfPath: "selected.pdf" }),
    message({ type: "done", stats: { publishedOcrTasks: 1 } })
  ]);
  const processed = [];

  const summary = await runHsmtYcktOcrWorker({
    connectFn: async () => rabbit,
    assertTopologyFn: async () => {},
    checkDependenciesFn: async () => ({ ok: true }),
    processTaskFn: async ({ task }) => {
      processed.push(task.fileId);
      return { ok: true, row: { fileId: task.fileId, ocrStatus: "ocr_completed" } };
    },
    recordFailureFn: async () => {
      throw new Error("recordFailureFn should not run");
    }
  });

  assert.deepEqual(processed, ["file-1"]);
  assert.equal(summary.counters.processed, 1);
  assert.equal(summary.counters.succeeded, 1);
  assert.equal(summary.counters.doneMessages, 1);
  assert.equal(rabbit.acked.length, 2);
  assert.equal(rabbit.nacked.length, 0);
});

test("runHsmtYcktOcrWorker fails before consuming when dependency preflight fails", async () => {
  let connected = false;

  await assert.rejects(
    runHsmtYcktOcrWorker({
      connectFn: async () => {
        connected = true;
        return fakeRabbit([]);
      },
      checkDependenciesFn: async () => {
        throw new Error("missing ocrmypdf");
      }
    }),
    /missing ocrmypdf/
  );
  assert.equal(connected, false);
});

test("runHsmtYcktOcrWorker records task failures and acks poison task", async () => {
  const rabbit = fakeRabbit([
    message({ type: "hsmt-yckt-ocr", fileId: "bad-file", selectedPdfPath: "bad.pdf" }),
    message({ type: "done", stats: { publishedOcrTasks: 1 } })
  ]);
  const failures = [];

  const summary = await runHsmtYcktOcrWorker({
    connectFn: async () => rabbit,
    assertTopologyFn: async () => {},
    checkDependenciesFn: async () => ({ ok: true }),
    processTaskFn: async () => {
      throw new Error("boom");
    },
    recordFailureFn: async (task, error) => {
      failures.push({ task, error });
      return { ok: false };
    }
  });

  assert.equal(summary.counters.processed, 1);
  assert.equal(summary.counters.failed, 1);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].task.fileId, "bad-file");
  assert.equal(rabbit.acked.length, 2);
});
