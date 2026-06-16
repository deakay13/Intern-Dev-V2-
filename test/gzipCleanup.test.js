import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { cleanupGzipFiles } from "../src/runtime/cleanupGzipArtifacts.js";

test("cleanupGzipFiles removes only gzip artifacts and keeps NDJSON and downloaded files", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-gzip-cleanup-"));
  const gzipDir = join(root, "gzip");
  const nestedDir = join(gzipDir, "detail");
  const downloadDir = join(root, "files", "download");
  await fs.mkdir(nestedDir, { recursive: true });
  await fs.mkdir(downloadDir, { recursive: true });

  const gzipFile = join(nestedDir, "IB1.gz");
  const ndjsonFile = join(root, "raw.ndjson");
  const downloadedFile = join(downloadDir, "IB1__file__id.pdf");
  await fs.writeFile(gzipFile, "gzip");
  await fs.writeFile(ndjsonFile, "{}\n");
  await fs.writeFile(downloadedFile, "pdf");

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const summary = await cleanupGzipFiles({ gzipDirs: [gzipDir], dryRun: false });

  assert.equal(summary.scannedFileCount, 1);
  assert.equal(summary.deletedFileCount, 1);
  await assert.rejects(fs.access(gzipFile), /ENOENT/);
  await assert.doesNotReject(fs.access(ndjsonFile));
  await assert.doesNotReject(fs.access(downloadedFile));
});

test("cleanupGzipFiles dry-run reports gzip artifacts without deleting them", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-gzip-cleanup-dry-"));
  const gzipFile = join(root, "page-0001.gz");
  await fs.writeFile(gzipFile, "gzip");

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const summary = await cleanupGzipFiles({ gzipDirs: [root], dryRun: true });

  assert.equal(summary.scannedFileCount, 1);
  assert.equal(summary.deletedFileCount, 1);
  await assert.doesNotReject(fs.access(gzipFile));
});
