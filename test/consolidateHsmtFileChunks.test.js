import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { consolidateHsmtFileChunks } from "../src/runtime/consolidateHsmtFileChunks.js";

test("consolidateHsmtFileChunks writes one NDJSON file and removes legacy JSON chunks", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-hsmt-chunk-migrate-"));
  const outputFile = join(root, "technical-requirement-file-chunks.ndjson");
  const chunkOne = join(root, "chunk-0001.json");
  const chunkTwo = join(root, "chunk-0002.json");

  await fs.writeFile(chunkTwo, JSON.stringify({ chunkIndex: 1, startIndex: 2, endIndex: 2, files: [{ fileId: "c" }] }));
  await fs.writeFile(chunkOne, JSON.stringify({ chunkIndex: 0, startIndex: 0, endIndex: 1, files: [{ fileId: "a" }, { fileId: "b" }] }));

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const summary = await consolidateHsmtFileChunks({ chunkDir: root, outputFile });
  const rows = (await fs.readFile(outputFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));

  assert.equal(summary.legacyFileCount, 2);
  assert.equal(summary.outputRows, 2);
  assert.equal(summary.deletedLegacyFileCount, 2);
  assert.deepEqual(rows.map((row) => row.chunkIndex), [0, 1]);
  assert.equal(rows[0].totalFiles, 2);
  await assert.rejects(fs.access(chunkOne), /ENOENT/);
  await assert.rejects(fs.access(chunkTwo), /ENOENT/);
});

test("consolidateHsmtFileChunks dry-run does not write or delete files", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-hsmt-chunk-dry-"));
  const outputFile = join(root, "technical-requirement-file-chunks.ndjson");
  const chunkFile = join(root, "chunk-0001.json");
  await fs.writeFile(chunkFile, JSON.stringify({ files: [{ fileId: "a" }] }));

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const summary = await consolidateHsmtFileChunks({ chunkDir: root, outputFile, dryRun: true });

  assert.equal(summary.legacyFileCount, 1);
  assert.equal(summary.outputRows, 1);
  assert.equal(summary.deletedLegacyFileCount, 0);
  await assert.doesNotReject(fs.access(chunkFile));
  await assert.rejects(fs.access(outputFile), /ENOENT/);
});
