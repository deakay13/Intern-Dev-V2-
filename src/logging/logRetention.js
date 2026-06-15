import fs from "fs/promises";
import { join } from "path";
import { DB_CONFIG, LOG_CONFIG, OUTPUT_PATHS } from "../config/appConfig.js";
import { createSqlPool, sql } from "../db/sqlServerPool.js";
import { quoteSqlPath } from "../db/sqlIdentifiers.js";

function tablePath(tableName) {
  return quoteSqlPath(DB_CONFIG.schema, tableName);
}

function cutoffDate({ retentionDays, now = new Date() }) {
  return new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
}

async function listLogFiles(logDir) {
  const entries = await fs.readdir(logDir, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".log"))
    .map((entry) => join(logDir, entry.name));
}

export async function cleanupOldLogFiles({
  logDir = OUTPUT_PATHS.logDir,
  retentionDays = LOG_CONFIG.retentionDays,
  dryRun = LOG_CONFIG.cleanup.dryRun,
  now = new Date()
} = {}) {
  const cutoff = cutoffDate({ retentionDays, now });
  const files = await listLogFiles(logDir);
  const deletedFiles = [];
  const keptFiles = [];

  for (const filePath of files) {
    const stat = await fs.stat(filePath);
    if (stat.mtime <= cutoff) {
      deletedFiles.push(filePath);
      if (!dryRun) {
        await fs.rm(filePath, { force: true });
      }
      continue;
    }
    keptFiles.push(filePath);
  }

  return {
    logDir,
    retentionDays,
    dryRun,
    cutoffAt: cutoff.toISOString(),
    scannedFileCount: files.length,
    deletedFileCount: deletedFiles.length,
    keptFileCount: keptFiles.length,
    deletedFiles
  };
}

async function deleteTableRows(pool, tableName, columnName, cutoff, dryRun) {
  if (dryRun) {
    const request = pool.request();
    request.input("cutoff", sql.DateTime2, cutoff);
    const result = await request.query(`
SELECT COUNT_BIG(*) AS [count]
FROM ${tablePath(tableName)}
WHERE [${columnName}] < @cutoff;
`);
    return Number(result.recordset?.[0]?.count ?? 0);
  }

  const request = pool.request();
  request.input("cutoff", sql.DateTime2, cutoff);
  const result = await request.query(`
DELETE FROM ${tablePath(tableName)}
WHERE [${columnName}] < @cutoff;
SELECT @@ROWCOUNT AS [count];
`);
  return Number(result.recordset?.[0]?.count ?? 0);
}

async function insertCleanupRun(pool, summary, status, error = null) {
  const request = pool.request();
  request.input("cleanupRunId", sql.NVarChar(120), summary.cleanupRunId);
  request.input("startedAt", sql.DateTime2, new Date(summary.startedAt));
  request.input("finishedAt", sql.DateTime2, new Date(summary.finishedAt));
  request.input("retentionDays", sql.Int, summary.retentionDays);
  request.input("cutoffAt", sql.DateTime2, new Date(summary.cutoffAt));
  request.input("deletedFileCount", sql.Int, summary.deletedFileCount);
  request.input("deletedDbRunRows", sql.Int, summary.deletedDbRunRows ?? 0);
  request.input("deletedDbStepRows", sql.Int, summary.deletedDbStepRows ?? 0);
  request.input("deletedDbCleanupRows", sql.Int, summary.deletedDbCleanupRows ?? 0);
  request.input("status", sql.NVarChar(30), status);
  request.input("errorMessage", sql.NVarChar(sql.MAX), error?.message ?? null);
  await request.query(`
INSERT INTO ${tablePath("PipelineLogCleanup")}
  ([cleanupRunId], [startedAt], [finishedAt], [retentionDays], [cutoffAt], [deletedFileCount], [deletedDbRunRows], [deletedDbStepRows], [deletedDbCleanupRows], [status], [errorMessage])
VALUES
  (@cleanupRunId, @startedAt, @finishedAt, @retentionDays, @cutoffAt, @deletedFileCount, @deletedDbRunRows, @deletedDbStepRows, @deletedDbCleanupRows, @status, @errorMessage);
`);
}

export async function cleanupDatabaseLogRows({
  retentionDays = LOG_CONFIG.retentionDays,
  dryRun = LOG_CONFIG.cleanup.dryRun,
  now = new Date()
} = {}) {
  const cutoff = cutoffDate({ retentionDays, now });
  const pool = await createSqlPool(DB_CONFIG.database);
  try {
    const deletedDbStepRows = await deleteTableRows(pool, "PipelineStepLog", "eventTime", cutoff, dryRun);
    const deletedDbRunRows = await deleteTableRows(pool, "PipelineRunLog", "createdAt", cutoff, dryRun);
    const deletedDbCleanupRows = await deleteTableRows(pool, "PipelineLogCleanup", "createdAt", cutoff, dryRun);
    return {
      deletedDbRunRows,
      deletedDbStepRows,
      deletedDbCleanupRows
    };
  } finally {
    await pool.close();
  }
}

export async function recordCleanupRun(summary, status = "success", error = null) {
  if (!LOG_CONFIG.cleanup.dbEnabled) {
    return { skipped: true, reason: "LOG_CLEANUP_DB_ENABLED=false" };
  }

  const pool = await createSqlPool(DB_CONFIG.database);
  try {
    await insertCleanupRun(pool, summary, status, error);
    return { inserted: true };
  } finally {
    await pool.close();
  }
}

export async function runLogCleanup({
  retentionDays = LOG_CONFIG.retentionDays,
  dryRun = LOG_CONFIG.cleanup.dryRun,
  includeDb = LOG_CONFIG.cleanup.dbEnabled,
  now = new Date()
} = {}) {
  const startedAt = new Date();
  const cleanupRunId = `log-cleanup-${startedAt.toISOString().replace(/[:.]/g, "-")}`;
  const fileResult = await cleanupOldLogFiles({ retentionDays, dryRun, now });
  let dbResult = {};
  let dbError = null;

  if (includeDb) {
    try {
      dbResult = await cleanupDatabaseLogRows({ retentionDays, dryRun, now });
    } catch (error) {
      dbError = error;
    }
  }

  const finishedAt = new Date();
  const summary = {
    cleanupRunId,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    retentionDays,
    dryRun,
    includeDb,
    ...fileResult,
    deletedDbRunRows: dbResult.deletedDbRunRows ?? 0,
    deletedDbStepRows: dbResult.deletedDbStepRows ?? 0,
    deletedDbCleanupRows: dbResult.deletedDbCleanupRows ?? 0,
    dbError: dbError ? { message: dbError.message, code: dbError.code ?? null } : null
  };

  if (includeDb) {
    await recordCleanupRun(summary, dbError ? "partial" : "success", dbError).catch(() => null);
  }

  return summary;
}
