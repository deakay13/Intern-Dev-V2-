import fs from "fs/promises";
import { randomUUID } from "crypto";
import { join } from "path";
import { fileURLToPath } from "url";
import { DB_CONFIG, OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import { createJobLogFile, durationSummary } from "../logging/jobLogFile.js";
import { getEnabledDetailApiGroups } from "../scan/detailApiGroups.js";
import { readJsonFile } from "../scan/gzipSupport.js";
import { detailTableNames, mergeDetailRawSql } from "./detailSchema.js";
import { mapDetailImportRow } from "./detailRowMapper.js";
import { createSqlPool, sql } from "./sqlServerPool.js";

function chunkRows(rows, chunkSize) {
  const chunks = [];
  for (let index = 0; index < rows.length; index += chunkSize) {
    chunks.push(rows.slice(index, index + chunkSize));
  }
  return chunks;
}

function createDetailStagingTable(rows) {
  const table = new sql.Table(DB_CONFIG.tables.detailRawStaging);
  table.schema = DB_CONFIG.schema;
  table.create = false;
  table.columns.add("runId", sql.UniqueIdentifier, { nullable: false });
  table.columns.add("recordKey", sql.NVarChar(200), { nullable: false });
  table.columns.add("sourceGroup", sql.NVarChar(50), { nullable: false });
  table.columns.add("bidForm", sql.NVarChar(50), { nullable: true });
  table.columns.add("id", sql.NVarChar(100), { nullable: true });
  table.columns.add("notifyId", sql.NVarChar(100), { nullable: true });
  table.columns.add("notifyNo", sql.NVarChar(100), { nullable: true });
  table.columns.add("payloadHash", sql.Char(64), { nullable: false });
  table.columns.add("payloadJson", sql.NVarChar(sql.MAX), { nullable: false });

  for (const row of rows) {
    table.rows.add(
      row.runId,
      row.recordKey,
      row.sourceGroup,
      row.bidForm,
      row.id,
      row.notifyId,
      row.notifyNo,
      row.payloadHash,
      row.payloadJson
    );
  }

  return table;
}

async function readGroupJsonArray(filePath, label) {
  try {
    const rows = await readJsonFile(filePath);
    if (!Array.isArray(rows)) {
      throw new Error(`${label} must be a JSON array.`);
    }
    return rows;
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`${label} not found: ${filePath}`);
    }
    throw error;
  }
}

async function mapGroupRows({ runId, group }) {
  const metadataFile = join(OUTPUT_PATHS.byBidFormDir, group.fileName);
  const detailFile = join(OUTPUT_PATHS.detailExtractDir, group.fileName);
  const metadataRows = await readGroupJsonArray(metadataFile, `${group.label} metadata file`);
  const detailRows = await readGroupJsonArray(detailFile, `${group.label} extracted detail file`);

  if (metadataRows.length !== detailRows.length) {
    throw new Error(
      `${group.label} metadata/detail row count mismatch: metadata=${metadataRows.length}, detail=${detailRows.length}.`
    );
  }

  return detailRows.map((detail, index) =>
    mapDetailImportRow({
      runId,
      group,
      metadata: metadataRows[index],
      detail,
      index
    })
  );
}

async function insertImportRun(pool, runId, startedAt) {
  const names = detailTableNames(DB_CONFIG);
  await pool.request()
    .input("runId", sql.UniqueIdentifier, runId)
    .input("startedAt", sql.DateTime2, startedAt)
    .query(`
INSERT INTO ${names.importRun} (runId, jobName, status, startedAt)
VALUES (@runId, N'db:import:details', N'running', @startedAt);
`);
}

async function finishImportRun(pool, runId, summary, status, errorMessage = null) {
  const names = detailTableNames(DB_CONFIG);
  await pool.request()
    .input("runId", sql.UniqueIdentifier, runId)
    .input("finishedAt", sql.DateTime2, new Date())
    .input("rowsRead", sql.Int, summary.rowsRead)
    .input("rowsStaged", sql.Int, summary.rowsStaged)
    .input("rowsInserted", sql.Int, summary.rowsInserted)
    .input("rowsUpdated", sql.Int, summary.rowsUpdated)
    .input("status", sql.NVarChar(30), status)
    .input("errorMessage", sql.NVarChar(sql.MAX), errorMessage)
    .query(`
UPDATE ${names.importRun}
SET
  status = @status,
  finishedAt = @finishedAt,
  rowsRead = @rowsRead,
  rowsStaged = @rowsStaged,
  rowsInserted = @rowsInserted,
  rowsUpdated = @rowsUpdated,
  errorMessage = @errorMessage
WHERE runId = @runId;
`);
}

async function clearStagingRows(pool, runId) {
  const names = detailTableNames(DB_CONFIG);
  await pool.request()
    .input("runId", sql.UniqueIdentifier, runId)
    .query(`DELETE FROM ${names.staging} WHERE runId = @runId;`);
}

async function bulkInsertRows(pool, rows, logger) {
  const chunks = chunkRows(rows, DB_CONFIG.importChunkSize);
  let staged = 0;

  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    const table = createDetailStagingTable(chunk);
    await pool.request().bulk(table);
    staged += chunk.length;
    await logger.info("detail import chunk staged", {
      chunk: index + 1,
      chunks: chunks.length,
      rows: chunk.length,
      staged
    });
  }

  return staged;
}

async function mergeStagedRows(pool, runId) {
  const result = await pool.request()
    .input("runId", sql.UniqueIdentifier, runId)
    .query(mergeDetailRawSql(DB_CONFIG));
  const row = result.recordset?.[0] ?? {};
  return {
    rowsInserted: Number(row.rowsInserted ?? 0),
    rowsUpdated: Number(row.rowsUpdated ?? 0)
  };
}

export async function importDetailRecords() {
  const logger = await createJobLogFile("db-import-detail");
  const startedAt = logger.startedAt;
  const runId = randomUUID();
  const groups = getEnabledDetailApiGroups(SCAN_CONFIG.detailEnabledBidForms);
  const summary = {
    runId,
    groups: groups.length,
    rowsRead: 0,
    rowsStaged: 0,
    rowsInserted: 0,
    rowsUpdated: 0
  };
  let pool;

  await logger.info("detail import job started", {
    runId,
    database: DB_CONFIG.database,
    schema: DB_CONFIG.schema,
    importChunkSize: DB_CONFIG.importChunkSize,
    inputDir: OUTPUT_PATHS.detailExtractDir
  });

  try {
    await fs.access(OUTPUT_PATHS.detailExtractDir);
    pool = await createSqlPool(DB_CONFIG.database);
    await insertImportRun(pool, runId, startedAt);
    await clearStagingRows(pool, runId);

    const rows = [];
    for (const group of groups) {
      const groupRows = await mapGroupRows({ runId, group });
      rows.push(...groupRows);
      await logger.info("detail import group mapped", {
        group: group.label,
        rows: groupRows.length
      });
    }

    summary.rowsRead = rows.length;
    summary.rowsStaged = await bulkInsertRows(pool, rows, logger);

    const mergeSummary = await mergeStagedRows(pool, runId);
    summary.rowsInserted = mergeSummary.rowsInserted;
    summary.rowsUpdated = mergeSummary.rowsUpdated;

    const speed = durationSummary(startedAt);
    await finishImportRun(pool, runId, summary, "finished");
    await logger.info("detail import job finished", {
      ...summary,
      ...speed,
      rowsPerSecond: speed.durationSeconds > 0
        ? Number((summary.rowsRead / speed.durationSeconds).toFixed(3))
        : null
    });

    return {
      logFile: logger.filePath,
      speed,
      ...summary
    };
  } catch (error) {
    if (pool) {
      await finishImportRun(pool, runId, summary, "failed", error.message).catch(() => {});
    }
    await logger.error("detail import job failed", {
      runId,
      error: error.message,
      ...summary
    });
    throw error;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const summary = await importDetailRecords();
    console.log(JSON.stringify(summary, null, 2));
  } catch (error) {
    process.exitCode = 1;
    console.error(`Detail import failed: ${error.message}`);
  }
}
