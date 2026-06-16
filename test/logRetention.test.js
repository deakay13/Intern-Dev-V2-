import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { LOG_CONFIG, OUTPUT_PATHS } from "../src/config/appConfig.js";
import {
  cleanupOldLogFiles,
  recordCleanupRun,
  runLogCleanup
} from "../src/logging/logRetention.js";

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

test("recordCleanupRun skips database writes when cleanup DB logging is disabled", async (t) => {
  const previous = LOG_CONFIG.cleanup.dbEnabled;
  LOG_CONFIG.cleanup.dbEnabled = false;
  t.after(() => {
    LOG_CONFIG.cleanup.dbEnabled = previous;
  });

  const result = await recordCleanupRun({
    cleanupRunId: "cleanup-1",
    startedAt: "2026-06-15T00:00:00.000Z",
    finishedAt: "2026-06-15T00:00:01.000Z",
    retentionDays: 14,
    cutoffAt: "2026-06-01T00:00:00.000Z",
    deletedFileCount: 0
  });

  assert.deepEqual(result, { skipped: true, reason: "LOG_CLEANUP_DB_ENABLED=false" });
});

test("runLogCleanup returns a file-only summary when database cleanup is disabled", async () => {
  const dir = await mkdtemp(join(tmpdir(), "msc-log-retention-"));
  const previousLogDir = OUTPUT_PATHS.logDir;
  try {
    OUTPUT_PATHS.logDir = dir;
    const oldLog = join(dir, "old.log");
    await writeFile(oldLog, "old");
    await utimes(oldLog, new Date("2026-05-01T00:00:00.000Z"), new Date("2026-05-01T00:00:00.000Z"));

    const summary = await runLogCleanup({
      retentionDays: 14,
      dryRun: true,
      includeDb: false,
      now: new Date("2026-06-15T00:00:00.000Z")
    });

    assert.equal(summary.includeDb, false);
    assert.equal(summary.dryRun, true);
    assert.equal(summary.deletedFileCount, 1);
    assert.equal(summary.deletedDbRunRows, 0);
    assert.equal(summary.dbError, null);
  } finally {
    OUTPUT_PATHS.logDir = previousLogDir;
    await rm(dir, { recursive: true, force: true });
  }
});
