import { createReadStream } from "fs";
import fs from "fs/promises";
import { createHash } from "crypto";
import { join } from "path";
import { fileURLToPath } from "url";
import { DB_CONFIG, OUTPUT_PATHS } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import { readRecordsFile } from "../scan/gzipSupport.js";
import {
  buildHoSoMoiThauFileTaiLieuPayload,
  buildYcktOcrResultIndex,
  findYcktOcrResultForDownloadRow,
  isImportableYcktDownloadRow,
  mapYcktDownloadRowToFileTaiLieuItem
} from "./hsmtYcktFileMapper.js";
import { quoteSqlPath } from "./sqlIdentifiers.js";
import { createSqlPool, sql } from "./sqlServerPool.js";

const YCKT_DOWNLOAD_MANIFEST_FILE = join(OUTPUT_PATHS.hsmtFileDownloadDir, "yckt-download-manifest.ndjson");
const HOSO_MOI_THAU_TABLE = "HoSoMoiThau";

function tablePath(tableName, config = DB_CONFIG) {
  return quoteSqlPath(config.schema, tableName);
}

export function buildSelectHoSoMoiThauByTbmtIdSql(config = DB_CONFIG) {
  return `
SELECT TOP 1 [hsmtId], [tbmtId], [FileTaiLieu]
FROM ${tablePath(HOSO_MOI_THAU_TABLE, config)}
WHERE [tbmtId] = @tbmtId;
`;
}

export function buildUpdateHoSoMoiThauFileTaiLieuSql(config = DB_CONFIG) {
  return `
UPDATE ${tablePath(HOSO_MOI_THAU_TABLE, config)}
SET [FileTaiLieu] = @fileTaiLieu
WHERE [tbmtId] = @tbmtId;
`;
}

async function readOptionalRecords(filePath) {
  try {
    return await readRecordsFile(filePath);
  } catch (error) {
    if (error?.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function sha256File(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

export async function validateLocalPdfFile(filePath, expectedSha256 = null) {
  if (!filePath) {
    return { valid: false, reason: "missing_path", path: filePath };
  }

  let handle = null;
  try {
    const stat = await fs.stat(filePath);
    handle = await fs.open(filePath, "r");
    const magicBuffer = Buffer.alloc(5);
    await handle.read(magicBuffer, 0, 5, 0);
    const magic = magicBuffer.toString("utf-8");
    if (magic !== "%PDF-") {
      return { valid: false, reason: "invalid_pdf_magic", path: filePath, size: stat.size, magic };
    }

    const sha256 = await sha256File(filePath);
    if (expectedSha256 && sha256 !== expectedSha256) {
      return {
        valid: false,
        reason: "sha256_mismatch",
        path: filePath,
        size: stat.size,
        magic,
        sha256,
        expectedSha256
      };
    }

    return { valid: true, reason: null, path: filePath, size: stat.size, magic, sha256 };
  } catch (error) {
    return { valid: false, reason: error?.code === "ENOENT" ? "file_not_found" : "file_read_failed", path: filePath, error: error.message };
  } finally {
    if (handle) {
      await handle.close();
    }
  }
}

async function findHoSoMoiThau(transaction, tbmtId) {
  const request = new sql.Request(transaction);
  request.input("tbmtId", sql.VarChar(50), String(tbmtId));
  const result = await request.query(buildSelectHoSoMoiThauByTbmtIdSql());
  return result.recordset?.[0] ?? null;
}

async function updateHoSoMoiThauFileTaiLieu(transaction, tbmtId, fileTaiLieuPayload) {
  const request = new sql.Request(transaction);
  request.input("tbmtId", sql.VarChar(50), String(tbmtId));
  request.input("fileTaiLieu", sql.NVarChar(sql.MAX), JSON.stringify(fileTaiLieuPayload));
  const result = await request.query(buildUpdateHoSoMoiThauFileTaiLieuSql());
  return result.rowsAffected?.[0] ?? 0;
}

function addGroupedItem(groups, tbmtId, item) {
  if (!groups.has(tbmtId)) {
    groups.set(tbmtId, []);
  }
  groups.get(tbmtId).push(item);
}

function sortGroupedItems(groups) {
  for (const items of groups.values()) {
    items.sort((left, right) => {
      const leftScore = Number(left.candidateScore ?? 0);
      const rightScore = Number(right.candidateScore ?? 0);
      if (left.sourcePhase !== right.sourcePhase) {
        return String(left.sourcePhase ?? "").localeCompare(String(right.sourcePhase ?? ""));
      }
      if (leftScore !== rightScore) {
        return rightScore - leftScore;
      }
      return String(left.fileName ?? "").localeCompare(String(right.fileName ?? ""));
    });
  }
}

async function buildImportGroups(downloadRows, ocrRows) {
  const ocrIndex = buildYcktOcrResultIndex(ocrRows);
  const groups = new Map();
  const skipped = [];
  const stats = {
    sourceRows: downloadRows.length,
    ocrRows: ocrRows.length,
    importableRows: 0,
    skippedRows: 0,
    invalidLocalPdfRows: 0,
    invalidLocalOcrPdfRows: 0
  };

  for (const row of downloadRows) {
    if (!isImportableYcktDownloadRow(row)) {
      stats.skippedRows += 1;
      continue;
    }
    stats.importableRows += 1;

    const pdfValidation = await validateLocalPdfFile(row.selectedPdfPath, row.selectedPdfSha256);
    if (!pdfValidation.valid) {
      stats.invalidLocalPdfRows += 1;
      skipped.push({
        notifyNo: row.notifyNo ?? null,
        fileId: row.fileId ?? null,
        fileName: row.fileName ?? null,
        reason: pdfValidation.reason,
        selectedPdfPath: row.selectedPdfPath ?? null
      });
      continue;
    }

    const ocrRow = findYcktOcrResultForDownloadRow(ocrIndex, row);
    let usableOcrRow = ocrRow;
    let ocrPdfValidation = null;
    if (ocrRow?.ocrPdfPath && ocrRow?.ocrPdfSha256) {
      ocrPdfValidation = await validateLocalPdfFile(ocrRow.ocrPdfPath, ocrRow.ocrPdfSha256);
      if (!ocrPdfValidation.valid) {
        stats.invalidLocalOcrPdfRows += 1;
        usableOcrRow = null;
      }
    }

    addGroupedItem(groups, String(row.notifyNo), mapYcktDownloadRowToFileTaiLieuItem(row, {
      ocrRow: usableOcrRow,
      pdfValidation,
      ocrPdfValidation: usableOcrRow ? ocrPdfValidation : null
    }));
  }

  sortGroupedItems(groups);
  return { groups, skipped, stats };
}

export async function importHsmtYcktFiles({
  downloadManifestFile = YCKT_DOWNLOAD_MANIFEST_FILE,
  ocrResultsFile = OUTPUT_PATHS.hsmtYcktOcrResultsFile
} = {}) {
  const logger = await createJobLogFile("db-import-hsmt-yckt-files", FLOW_LOG_CONTEXTS.hsmtYcktFileImport);
  const startedAt = logger.startedAt;
  const downloadRows = await readRecordsFile(downloadManifestFile);
  const ocrRows = await readOptionalRecords(ocrResultsFile);
  const { groups, skipped, stats } = await buildImportGroups(downloadRows, ocrRows);
  const pool = await createSqlPool(DB_CONFIG.database);
  const transaction = new sql.Transaction(pool);
  const counters = {
    groups: groups.size,
    updatedHoSoMoiThau: 0,
    unmatchedTbmt: 0,
    filesWritten: 0
  };

  await logger.info("hsmt yckt file import started", {
    database: DB_CONFIG.database,
    schema: DB_CONFIG.schema,
    downloadManifestFile,
    ocrResultsFile,
    ...stats,
    groups: groups.size
  });

  try {
    await transaction.begin();

    for (const [tbmtId, files] of groups.entries()) {
      const existing = await findHoSoMoiThau(transaction, tbmtId);
      if (!existing) {
        counters.unmatchedTbmt += 1;
        await logger.warn("hsmt yckt file import skipped unmatched tbmtId", {
          tbmtId,
          files: files.length
        });
        continue;
      }

      const payload = buildHoSoMoiThauFileTaiLieuPayload({
        tbmtId,
        files,
        existingValue: existing.FileTaiLieu ?? null,
        importedAt: startedAt,
        sourceFiles: {
          downloadManifest: downloadManifestFile,
          ocrResults: ocrRows.length > 0 ? ocrResultsFile : null
        }
      });
      const affected = await updateHoSoMoiThauFileTaiLieu(transaction, tbmtId, payload);
      counters.updatedHoSoMoiThau += affected > 0 ? 1 : 0;
      counters.filesWritten += affected > 0 ? files.length : 0;
    }

    await transaction.commit();

    const summary = {
      logFile: logger.filePath,
      database: DB_CONFIG.database,
      schema: DB_CONFIG.schema,
      downloadManifestFile,
      ocrResultsFile: ocrRows.length > 0 ? ocrResultsFile : null,
      ...stats,
      skippedInvalidLocalFiles: skipped,
      ...counters,
      ...durationSummary(startedAt)
    };
    await logger.info("hsmt yckt file import finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    try {
      await transaction.rollback();
    } catch {
      // Keep the original import error as the useful failure.
    }
    const summary = {
      database: DB_CONFIG.database,
      schema: DB_CONFIG.schema,
      downloadManifestFile,
      error: errorSummary(error),
      ...durationSummary(startedAt)
    };
    await logger.error("hsmt yckt file import failed", summary);
    await writeJobResult(logger, "failed", summary);
    throw error;
  } finally {
    await pool.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  importHsmtYcktFiles()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      console.error(`HSMT YCKT file import failed: ${error.message}`);
      process.exitCode = 1;
    });
}
