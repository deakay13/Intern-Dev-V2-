import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { publishHsmtYcktOcrTasks } from "../src/microservices/publishHsmtYcktOcrTasks.js";
import { writeNdjson } from "../src/scan/gzipSupport.js";

async function tempRoot(t) {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-hsmt-ocr-publish-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

function fakeRabbit() {
  return {
    connection: { close: async () => {} },
    channel: {
      purged: null,
      async purgeQueue(queueName) {
        this.purged = queueName;
      },
      async close() {}
    }
  };
}

test("publishHsmtYcktOcrTasks publishes only selected PDF tasks and done message", async (t) => {
  const root = await tempRoot(t);
  const manifestFile = join(root, "manifest.ndjson");
  const skipFile = join(root, "skips.ndjson");
  await writeNdjson(manifestFile, [
    {
      status: "selected",
      packageKey: "IB-1",
      packageId: "pkg-1",
      notifyNo: "IB-1",
      fileId: "file-1",
      fileName: "YCKT.pdf",
      sourcePhase: "P2",
      sourceType: "pdf",
      selectedPdfPath: "selected-1.pdf",
      selectedPdfSha256: "sha-1"
    },
    {
      status: "downloaded",
      packageKey: "IB-2",
      fileId: "file-2",
      selectedPdfPath: null
    },
    {
      status: "selected",
      packageKey: "IB-3",
      fileId: "file-3"
    }
  ]);

  const rabbit = fakeRabbit();
  const published = [];
  const summary = await publishHsmtYcktOcrTasks({
    manifestFile,
    skipFile,
    runId: "run-ocr",
    connectFn: async () => rabbit,
    assertTopologyFn: async () => {},
    publishFn: (_channel, routingKey, payload) => {
      published.push({ routingKey, payload });
      return true;
    },
    purgeQueue: true
  });

  assert.equal(summary.publishedOcrTasks, 1);
  assert.equal(summary.skippedOcrTasks, 2);
  assert.equal(published.length, 2);
  assert.equal(published[0].routingKey, "task.hsmt-ocr");
  assert.equal(published[0].payload.type, "hsmt-yckt-ocr");
  assert.equal(published[0].payload.selectedPdfPath, "selected-1.pdf");
  assert.equal(published[1].payload.type, "done");
  assert.equal(published[1].payload.stats.publishedOcrTasks, 1);
  assert.match(await fs.readFile(skipFile, "utf-8"), /not_selected/);
  assert.match(await fs.readFile(skipFile, "utf-8"), /missing_selected_pdf_path/);
});

test("publishHsmtYcktOcrTasks supports limit and writes limit skips", async (t) => {
  const root = await tempRoot(t);
  const manifestFile = join(root, "manifest.ndjson");
  const skipFile = join(root, "skips.ndjson");
  await writeNdjson(manifestFile, [
    { status: "selected", fileId: "a", packageKey: "IB-A", selectedPdfPath: "a.pdf" },
    { status: "selected", fileId: "b", packageKey: "IB-B", selectedPdfPath: "b.pdf" }
  ]);

  const published = [];
  const summary = await publishHsmtYcktOcrTasks({
    manifestFile,
    skipFile,
    limit: 1,
    runId: "run-limit",
    connectFn: async () => fakeRabbit(),
    assertTopologyFn: async () => {},
    publishFn: (_channel, _routingKey, payload) => {
      published.push(payload);
      return true;
    },
    purgeQueue: false
  });

  assert.equal(summary.publishedOcrTasks, 1);
  assert.equal(summary.skippedOcrTasks, 1);
  assert.equal(published.filter((payload) => payload.type === "hsmt-yckt-ocr").length, 1);
  assert.match(await fs.readFile(skipFile, "utf-8"), /limit_exceeded/);
});
