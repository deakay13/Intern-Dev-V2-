import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { cleanupOldLogFiles } from "../src/logging/logRetention.js";

test("cleanupOldLogFiles deletes only log files older than retention", async () => {
  const dir = await mkdtemp(join(tmpdir(), "msc-log-retention-"));
  try {
    const oldLog = join(dir, "old.log");
    const newLog = join(dir, "new.log");
    const oldText = join(dir, "old.txt");
    await writeFile(oldLog, "old");
    await writeFile(newLog, "new");
    await writeFile(oldText, "keep");

    const now = new Date("2026-06-15T00:00:00.000Z");
    await utimes(oldLog, new Date("2026-05-01T00:00:00.000Z"), new Date("2026-05-01T00:00:00.000Z"));
    await utimes(newLog, now, now);
    await utimes(oldText, new Date("2026-05-01T00:00:00.000Z"), new Date("2026-05-01T00:00:00.000Z"));

    const result = await cleanupOldLogFiles({
      logDir: dir,
      retentionDays: 14,
      dryRun: false,
      now
    });

    assert.equal(result.scannedFileCount, 2);
    assert.equal(result.deletedFileCount, 1);
    await assert.rejects(stat(oldLog));
    assert.equal(await readFile(newLog, "utf8"), "new");
    assert.equal(await readFile(oldText, "utf8"), "keep");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("cleanupOldLogFiles dry-run reports old files without deleting them", async () => {
  const dir = await mkdtemp(join(tmpdir(), "msc-log-retention-"));
  try {
    const oldLog = join(dir, "old.log");
    await writeFile(oldLog, "old");
    await utimes(oldLog, new Date("2026-05-01T00:00:00.000Z"), new Date("2026-05-01T00:00:00.000Z"));

    const result = await cleanupOldLogFiles({
      logDir: dir,
      retentionDays: 14,
      dryRun: true,
      now: new Date("2026-06-15T00:00:00.000Z")
    });

    assert.equal(result.deletedFileCount, 1);
    assert.equal(await readFile(oldLog, "utf8"), "old");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
