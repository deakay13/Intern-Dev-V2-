import { DB_CONFIG, LOG_CONFIG } from "../config/appConfig.js";
import { createSqlPool, sql } from "../db/sqlServerPool.js";
import { quoteSqlPath } from "../db/sqlIdentifiers.js";

function tablePath(tableName) {
  return quoteSqlPath(DB_CONFIG.schema, tableName);
}

function safeJson(value) {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return JSON.stringify({ unserializable: true });
  }
}

function toDateOrNull(value) {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function writeJobResultToDb({ logger, status, payload }) {
  if (!LOG_CONFIG.dbEnabled) {
    return { skipped: true, reason: "LOG_DB_ENABLED=false" };
  }

  const pool = await createSqlPool(DB_CONFIG.database);
  try {
    const request = pool.request();
    const flow = logger.flowContext ?? payload.flow ?? {};
    request.input("runId", sql.NVarChar(120), payload.runId ?? null);
    request.input("flowNumber", sql.NVarChar(20), flow.flowNumber ?? null);
    request.input("flowName", sql.NVarChar(150), flow.flowName ?? null);
    request.input("script", sql.NVarChar(150), flow.script ?? null);
    request.input("command", sql.NVarChar(sql.MAX), flow.command ?? payload.command ?? null);
    request.input("status", sql.NVarChar(30), status);
    request.input("logFile", sql.NVarChar(sql.MAX), logger.filePath ?? payload.logFile ?? null);
    request.input("startedAt", sql.DateTime2, toDateOrNull(payload.startedAt ?? logger.startedAt));
    request.input("finishedAt", sql.DateTime2, toDateOrNull(payload.finishedAt));
    request.input("durationMs", sql.BigInt, Number.isFinite(payload.durationMs) ? payload.durationMs : null);
    request.input("summaryJson", sql.NVarChar(sql.MAX), safeJson(payload));
    const result = await request.query(`
INSERT INTO ${tablePath("PipelineRunLog")}
  ([runId], [flowNumber], [flowName], [script], [command], [status], [logFile], [startedAt], [finishedAt], [durationMs], [summaryJson])
OUTPUT INSERTED.[runLogId] AS [runLogId]
VALUES
  (@runId, @flowNumber, @flowName, @script, @command, @status, @logFile, @startedAt, @finishedAt, @durationMs, @summaryJson);
`);
    return { inserted: true, runLogId: result.recordset?.[0]?.runLogId ?? null };
  } finally {
    await pool.close();
  }
}
