import { join } from "path";
import { fileURLToPath } from "url";
import { DB_CONFIG, OUTPUT_PATHS } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import { readRecordsFile } from "../scan/gzipSupport.js";
import { mapContractPoRawRowsToCleanRows } from "./contractPoCrawlMapper.js";
import { normalizeSqlValue } from "./importProcurementCrawlGroup.js";
import { quoteSqlIdentifier, quoteSqlPath } from "./sqlIdentifiers.js";
import { createSqlPool, sql } from "./sqlServerPool.js";

const CONTRACT_PO_DETAIL_RAW_FILE = join(OUTPUT_PATHS.contractPoDetailRawDir, "contract-po-detail.raw.ndjson");
const MISSING_VALUE = "Không có dữ liệu";

const DATE_COLUMNS = new Set([
  "NgayKiHopDong",
  "NgayHopDongHieuLuc"
]);

const BIT_COLUMNS = new Set([
  "TrongNuocHoacNgoaiNuoc",
  "GTCoNhieuPhanLo"
]);

const INTEGER_COLUMNS = new Set([
  "chuDauTuId",
  "nhaThauId",
  "hopDongId",
  "ThoiGianThucHienGT"
]);

const DECIMAL_COLUMNS = new Set([
  "GiaTruocThue_VNĐ",
  "Thue_VNĐ",
  "GiaSauThue_VNĐ"
]);

const IMPORT_COUNTS = [
  "ChuDauTu",
  "NhaThau",
  "ThongTinGoiThau",
  "ThongTinChuYeuHopDong",
  "ThongTinChiTietHopDong"
];

function tablePath(tableName) {
  return quoteSqlPath(DB_CONFIG.schema, tableName);
}

function hasOwn(source, key) {
  return Object.prototype.hasOwnProperty.call(source ?? {}, key);
}

function getPath(source, path) {
  const parts = String(path).split(".");
  let current = source;
  for (const part of parts) {
    if (current === null || typeof current !== "object" || !hasOwn(current, part)) {
      return { exists: false, value: undefined };
    }
    current = current[part];
  }
  return { exists: true, value: current };
}

function pickMappedValue(sources, aliases) {
  for (const source of sources) {
    for (const alias of aliases) {
      const found = getPath(source, alias);
      if (found.exists) {
        return found.value;
      }
    }
  }
  return MISSING_VALUE;
}

function pickKeyValue(sources, aliases, fallback = null) {
  for (const alias of aliases) {
    for (const source of sources) {
      const found = getPath(source, alias);
      if (found.exists && hasUsableValue(found.value)) {
        return String(found.value);
      }
    }
  }
  return fallback;
}

function hasUsableValue(value) {
  return value !== null && value !== undefined && value !== "" && value !== MISSING_VALUE;
}

function rowHasAnyUsableValue(row, columns) {
  return columns.some((column) => hasUsableValue(row[column]));
}

function sourcesFromExtractedRow(row) {
  return [
    row?.detail?.contract ?? {},
    row?.listContract ?? {},
    row?.sourceRecords?.[0] ?? {}
  ];
}

export function mapContractPoRecord(row) {
  const sources = sourcesFromExtractedRow(row);
  const goiThauId = pickKeyValue(
    sources,
    ["bidId", "notifyId", "notifyNo", "id"],
    row?.contractId ? String(row.contractId) : null
  );

  return {
    sourceContractId: row?.contractId ?? pickKeyValue(sources, ["id"]),
    goiThauId,
    chuDauTu: {
      MaChuDauTu: pickMappedValue(sources, ["investorCode"]),
      TenChuDauTu: pickMappedValue(sources, ["investorName"])
    },
    nhaThau: {
      MaDinhDanh: pickMappedValue(sources, ["contractorCode", "winningCode"]),
      TenNhaThau: pickMappedValue(sources, ["contractorName", "winningContractorName"])
    },
    goiThau: {
      goiThauId: goiThauId,
      MaGoiThau: pickMappedValue(sources, ["bidNo"]),
      TenGoiThau: pickMappedValue(sources, ["bidName"]),
      LinhVucDauThau: pickMappedValue(sources, ["investField"]),
      TrangThaiThongBao: pickMappedValue(sources, ["statusForNotify"]),
      HinhThucLCNT: pickMappedValue(sources, ["bidForm"]),
      LoaiHopDong: pickMappedValue(sources, ["contractType", "ctype"]),
      TrongNuocHoacNgoaiNuoc: pickMappedValue(sources, ["isDomestic"]),
      PhuongThucLCNT: pickMappedValue(sources, ["bidMode"]),
      ThoiGianThucHienGT: pickMappedValue(sources, ["timeBidding"]),
      DonViThoiGianThucHienGT: pickMappedValue(sources, ["timeBiddingUnit"]),
      GTCoNhieuPhanLo: pickMappedValue(sources, ["isMultiLot"])
    },
    hopDong: {
      goiThauId: goiThauId,
      SoHieuHopDong: pickMappedValue(sources, ["contractCode"]),
      NgayKiHopDong: pickMappedValue(sources, ["contractSignDate"]),
      TrangThaihopDong: pickMappedValue(sources, ["status"])
    },
    chiTietHopDong: {
      TenHopDong: pickMappedValue(sources, ["contractName", "ctName"]),
      LoaiHopDong: pickMappedValue(sources, ["contractType"]),
      ThoiGianThucHienGoiThau: pickMappedValue(sources, ["timeBidding"]),
      ThoiGianThucHienHopDong: pickMappedValue(sources, ["contractPeriodText"]),
      NgayHopDongHieuLuc: pickMappedValue(sources, ["contractEffectiveDate"]),
      GiaTruocThue_VNĐ: pickMappedValue(sources, ["priceBefore"]),
      Thue_VNĐ: pickMappedValue(sources, ["vatPrice"]),
      GiaSauThue_VNĐ: pickMappedValue(sources, ["priceAfter", "ctPriceAfter"])
    }
  };
}

function inputType(column) {
  if (DATE_COLUMNS.has(column)) {
    return sql.DateTime;
  }
  if (BIT_COLUMNS.has(column)) {
    return sql.Bit;
  }
  if (INTEGER_COLUMNS.has(column)) {
    return sql.Int;
  }
  if (DECIMAL_COLUMNS.has(column)) {
    return sql.Decimal(18, 2);
  }
  return sql.NVarChar(sql.MAX);
}

function normalizeValue(column, value) {
  if (Array.isArray(value) && value.length === 1) {
    return normalizeSqlValue(column, value[0]);
  }
  return normalizeSqlValue(column, value);
}

function columnsForInsert(row) {
  return Object.keys(row).filter((column) => row[column] !== undefined);
}

function insertSql(tableName, columns, outputColumn = null) {
  const outputClause = outputColumn
    ? `OUTPUT INSERTED.${quoteSqlIdentifier(outputColumn, "output column")} AS [inserted_id]\n`
    : "";
  return `
INSERT INTO ${tablePath(tableName)} (${columns.map((column) => quoteSqlIdentifier(column, "column")).join(", ")})
${outputClause}
VALUES (${columns.map((_, index) => `@p${index}`).join(", ")});
`;
}

async function insertRow(transaction, tableName, row, outputColumn = null) {
  const columns = columnsForInsert(row);
  const request = new sql.Request(transaction);
  columns.forEach((column, index) => {
    request.input(`p${index}`, inputType(column), normalizeValue(column, row[column]));
  });
  try {
    const result = await request.query(insertSql(tableName, columns, outputColumn));
    return result.recordset?.[0]?.inserted_id ?? null;
  } catch (error) {
    error.message = `${error.message} Table=${tableName}; columns=${columns.join(",")}`;
    throw error;
  }
}

async function findEntityId(transaction, tableName, idColumn, codeColumn, code, nameColumn, name) {
  const request = new sql.Request(transaction);
  request.input("code", sql.NVarChar(sql.MAX), hasUsableValue(code) ? normalizeValue(codeColumn, code) : null);
  request.input("name", sql.NVarChar(sql.MAX), hasUsableValue(name) ? normalizeValue(nameColumn, name) : null);
  const result = await request.query(`
SELECT TOP 1 ${quoteSqlIdentifier(idColumn, "id column")} AS [id]
FROM ${tablePath(tableName)}
WHERE (@code IS NOT NULL AND ${quoteSqlIdentifier(codeColumn, "code column")} = @code)
   OR (@code IS NULL AND @name IS NOT NULL AND ${quoteSqlIdentifier(nameColumn, "name column")} = @name);
`);
  return result.recordset?.[0]?.id ?? null;
}

async function ensureEntity(transaction, tableName, idColumn, row, codeColumn, nameColumn) {
  if (!rowHasAnyUsableValue(row, [codeColumn, nameColumn])) {
    return { id: null, inserted: false };
  }

  const existingId = await findEntityId(
    transaction,
    tableName,
    idColumn,
    codeColumn,
    row[codeColumn],
    nameColumn,
    row[nameColumn]
  );
  if (existingId !== null) {
    return { id: existingId, inserted: false };
  }

  const id = await insertRow(transaction, tableName, row, idColumn);
  return { id, inserted: true };
}

async function ensureGoiThau(transaction, row) {
  if (!hasUsableValue(row.goiThauId)) {
    return { inserted: false };
  }

  const existsRequest = new sql.Request(transaction);
  existsRequest.input("goiThauId", sql.VarChar(50), row.goiThauId);
  const exists = await existsRequest.query(`
SELECT TOP 1 1 AS [exists]
FROM ${tablePath("ThongTinGoiThau")}
WHERE [goiThauId] = @goiThauId;
`);
  if (exists.recordset.length > 0) {
    return { inserted: false };
  }

  await insertRow(transaction, "ThongTinGoiThau", row);
  return { inserted: true };
}

async function findExistingHopDongId(transaction, hopDong) {
  if (!hasUsableValue(hopDong.goiThauId) || !hasUsableValue(hopDong.SoHieuHopDong)) {
    return null;
  }

  const request = new sql.Request(transaction);
  request.input("goiThauId", sql.VarChar(50), hopDong.goiThauId);
  request.input("soHieuHopDong", sql.NVarChar(100), normalizeValue("SoHieuHopDong", hopDong.SoHieuHopDong));
  const result = await request.query(`
SELECT TOP 1 [hopDongId] AS [id]
FROM ${tablePath("ThongTinChuYeuHopDong")}
WHERE [goiThauId] = @goiThauId
  AND [SoHieuHopDong] = @soHieuHopDong;
`);
  return result.recordset?.[0]?.id ?? null;
}

async function countRows(pool, tableName) {
  const result = await pool.request().query(`SELECT COUNT_BIG(*) AS [row_count] FROM ${tablePath(tableName)};`);
  return Number(result.recordset[0]?.row_count ?? 0);
}

async function countImportedTables(pool) {
  const counts = {};
  for (const tableName of IMPORT_COUNTS) {
    counts[tableName] = await countRows(pool, tableName);
  }
  return counts;
}

async function importMappedRecord(transaction, mapped) {
  const inserted = {
    ChuDauTu: 0,
    NhaThau: 0,
    ThongTinGoiThau: 0,
    ThongTinChuYeuHopDong: 0,
    ThongTinChiTietHopDong: 0,
    skippedContracts: 0
  };

  if (!hasUsableValue(mapped.goiThauId)) {
    inserted.skippedContracts += 1;
    return inserted;
  }

  const chuDauTu = await ensureEntity(
    transaction,
    "ChuDauTu",
    "chuDauTuId",
    mapped.chuDauTu,
    "MaChuDauTu",
    "TenChuDauTu"
  );
  inserted.ChuDauTu += chuDauTu.inserted ? 1 : 0;

  const nhaThau = await ensureEntity(
    transaction,
    "NhaThau",
    "nhaThauId",
    mapped.nhaThau,
    "MaDinhDanh",
    "TenNhaThau"
  );
  inserted.NhaThau += nhaThau.inserted ? 1 : 0;

  const goiThau = {
    ...mapped.goiThau,
    chuDauTuId: chuDauTu.id,
    nhaThauId: nhaThau.id
  };
  const goiThauResult = await ensureGoiThau(transaction, goiThau);
  inserted.ThongTinGoiThau += goiThauResult.inserted ? 1 : 0;

  const existingHopDongId = await findExistingHopDongId(transaction, mapped.hopDong);
  if (existingHopDongId !== null) {
    inserted.skippedContracts += 1;
    return inserted;
  }

  const hopDongId = await insertRow(
    transaction,
    "ThongTinChuYeuHopDong",
    mapped.hopDong,
    "hopDongId"
  );
  inserted.ThongTinChuYeuHopDong += 1;

  await insertRow(transaction, "ThongTinChiTietHopDong", {
    hopDongId: hopDongId,
    ...mapped.chiTietHopDong
  });
  inserted.ThongTinChiTietHopDong += 1;

  return inserted;
}

function mergeCounts(target, source) {
  for (const [key, value] of Object.entries(source)) {
    target[key] = (target[key] ?? 0) + value;
  }
}

async function resolveContractPoImportFile(filePath) {
  if (filePath) {
    return filePath;
  }
  await readRecordsFile(CONTRACT_PO_DETAIL_RAW_FILE);
  return CONTRACT_PO_DETAIL_RAW_FILE;
}

function shouldNormalizeContractPoRaw(inputFile) {
  return inputFile === CONTRACT_PO_DETAIL_RAW_FILE || inputFile.includes(".raw.");
}

function normalizeContractPoImportRecord(record, inputFile) {
  if (!shouldNormalizeContractPoRaw(inputFile)) {
    return record;
  }
  return mapContractPoRawRowsToCleanRows([record])[0];
}

export async function importContractPoRecords(filePath = null) {
  const logger = await createJobLogFile("db-import-contract-po", FLOW_LOG_CONTEXTS.contractPoImport);
  const startedAt = logger.startedAt;
  const inputFile = await resolveContractPoImportFile(filePath);
  const records = await readRecordsFile(inputFile);
  const pool = await createSqlPool(DB_CONFIG.database);
  const transaction = new sql.Transaction(pool);
  const inserted = {};

  await logger.info("contract po import started", {
    database: DB_CONFIG.database,
    schema: DB_CONFIG.schema,
    filePath: inputFile,
    rows: records.length
  });

  try {
    await transaction.begin();

    for (const record of records) {
      const importRecord = normalizeContractPoImportRecord(record, inputFile);
      mergeCounts(inserted, await importMappedRecord(transaction, mapContractPoRecord(importRecord)));
    }

    await transaction.commit();

    const dbCounts = await countImportedTables(pool);
    const summary = {
      logFile: logger.filePath,
      database: DB_CONFIG.database,
      schema: DB_CONFIG.schema,
      filePath: inputFile,
      sourceRows: records.length,
      inserted,
      dbCounts,
      speed: durationSummary(startedAt)
    };
    await logger.info("contract po import finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    if (transaction._aborted !== true) {
      try {
        await transaction.rollback();
      } catch {
        // Keep the original import error as the useful failure.
      }
    }
    await logger.error("contract po import failed", {
      filePath: inputFile,
      error: errorSummary(error)
    });
    await writeJobResult(logger, "failed", {
      filePath: inputFile,
      ...durationSummary(startedAt),
      error: errorSummary(error)
    });
    throw error;
  } finally {
    await pool.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  importContractPoRecords(process.argv[2] ?? null)
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      console.error(`Contract PO import failed: ${error.message}`);
      process.exitCode = 1;
    });
}
