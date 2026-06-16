import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { consolidateSmartSearchRawPages } from "../src/runtime/consolidateSmartSearchRaw.js";

test("consolidateSmartSearchRawPages writes one raw NDJSON file and removes legacy pages", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-smart-search-raw-"));
  const outputFile = join(root, "smart-search-pages.raw.ndjson");
  const pageZero = join(root, "page-0000.ndjson");
  const pageOne = join(root, "page-0001.ndjson");

  await fs.writeFile(pageOne, `${JSON.stringify({ page: { currentPage: 1 }, agg: [] })}\n`);
  await fs.writeFile(pageZero, `${JSON.stringify({ page: { currentPage: 0 }, agg: [] })}\n`);

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const summary = await consolidateSmartSearchRawPages({ rawDir: root, outputFile });
  const rows = (await fs.readFile(outputFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));

  assert.equal(summary.legacyFileCount, 2);
  assert.equal(summary.outputRows, 2);
  assert.equal(summary.deletedLegacyFileCount, 2);
  assert.deepEqual(rows.map((row) => row.pageNumber), [0, 1]);
  assert.equal(rows[0].response.page.currentPage, 0);
  await assert.rejects(fs.access(pageZero), /ENOENT/);
  await assert.rejects(fs.access(pageOne), /ENOENT/);
});

test("consolidateSmartSearchRawPages dry-run does not write or delete files", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-smart-search-raw-dry-"));
  const outputFile = join(root, "smart-search-pages.raw.ndjson");
  const pageFile = join(root, "page-0000.ndjson");
  await fs.writeFile(pageFile, `${JSON.stringify({ page: { currentPage: 0 } })}\n`);

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const summary = await consolidateSmartSearchRawPages({ rawDir: root, outputFile, dryRun: true });

  assert.equal(summary.legacyFileCount, 1);
  assert.equal(summary.outputRows, 1);
  assert.equal(summary.deletedLegacyFileCount, 0);
  await assert.doesNotReject(fs.access(pageFile));
  await assert.rejects(fs.access(outputFile), /ENOENT/);
});
