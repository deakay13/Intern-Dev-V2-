import { fileURLToPath } from "url";
import { DB_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import {
  assertValidProcurementGroup,
  DEFAULT_PROCUREMENT_GROUP,
  mapProcurementCrawlGroup,
  resolveProcurementGroups
} from "./procurementCrawlSource.js";
import { PROCUREMENT_DB_TABLES } from "./procurementDbMapper.js";
import { createSqlPool, sql } from "./sqlServerPool.js";
import { quoteSqlIdentifier, quoteSqlPath } from "./sqlIdentifiers.js";

export const PROCUREMENT_CRAWL_IMPORT_ORDER = [
  "ChuDauTu",
  "BenMoiThau",
  "NhaThau",
  "ThongTinGoiThau",
  "ThongBaoMoiThau",
  "ThongTinChung",
  "LoThau",
  "DiaDiem",
  "HoSoMoiThau",
  "ThongTinCoBan",
  "ThongTinChungKHLCNT",
  "ThongTinDuThau",
  "ThongTinQuyetDinhPheDuyet",
  "KetQuaLuaChonNhaThau",
  "KetQuaChaoGiaTrucTuyen",
  "ThongTinChaoGia",
  "ThongTinHangHoa",
  "ThongTinChuYeuHopDong",
  "ThongTinChiTietHopDong"
];

const IDENTITY_COLUMNS = {
  ChuDauTu: "chuDauTuId",
  BenMoiThau: "benMoiThauId",
  NhaThau: "nhaThauId",
  ThongTinChung: "ttChungId",
  LoThau: "loThauId",
  DiaDiem: "diaDiemId",
  HoSoMoiThau: "hsmtId",
  ThongTinCoBan: "ttcbId",
  ThongTinChungKHLCNT: "ttKhlcntId",
  ThongTinDuThau: "ttdtId",
  ThongTinQuyetDinhPheDuyet: "qdpdId",
  KetQuaLuaChonNhaThau: "kqId",
  KetQuaChaoGiaTrucTuyen: "kqChaoGiaId",
  ThongTinChaoGia: "ttChaoGiaId",
  ThongTinHangHoa: "hangHoaId",
  ThongTinChuYeuHopDong: "hopDongId",
  ThongTinChiTietHopDong: "ctHopDongId"
};

const FK_ID_COLUMNS = {
  ThongTinGoiThau: {
    chuDauTuId: "chuDauTuId",
    benMoiThauId: "benMoiThauId",
    nhaThauId: "nhaThauId"
  },
  ThongTinCoBan: {
    ttChungId: "ttChungId"
  },
  ThongTinChungKHLCNT: {
    ttChungId: "ttChungId"
  },
  ThongTinDuThau: {
    ttChungId: "ttChungId"
  },
  ThongTinQuyetDinhPheDuyet: {
    ttChungId: "ttChungId"
  },
  ThongTinChaoGia: {
    ttChungId: "ttChungId",
    loThauId: "loThauId"
  },
  ThongTinHangHoa: {
    ttChungId: "ttChungId"
  },
  ThongTinChiTietHopDong: {
    hopDongId: "hopDongId"
  }
};

const DATE_COLUMNS = new Set([
  "NgayPD",
  "ThoiGianChaoGiaCuoiCung",
  "ThoiDiemBDCG",
  "ThoiDiemKTCG",
  "NgayDangTaiThau",
  "ThoiDiemDongThau",
  "ThoiDiemMoThau",
  "NgayKiHopDong",
  "NgayHopDongHieuLuc"
]);

const BIT_COLUMNS = new Set([
  "TrongNuocHoacNgoaiNuoc",
  "GTCoNhieuPhanLo",
  "HinhThucDT"
]);

const INTEGER_COLUMNS = new Set([
  ...Object.values(IDENTITY_COLUMNS),
  "chuDauTuId",
  "benMoiThauId",
  "nhaThauId",
  "ttChungId",
  "loThauId",
  "SoLanChaoGia",
  "ThoiGianThucHienGT"
]);

const DECIMAL_COLUMNS = new Set([
  "GiaDuThau",
  "GiaDuThauCuoiCung",
  "DonGiaTrungThau",
  "ThanhTien",
  "GiaDuToanPhanLo",
  "GiaTranVND",
  "BuocGiaVND",
  "GiaDuToanGT",
  "GiaGT",
  "GiaGTDD",
  "SoTienBaoDam",
  "KhoiLuong",
  "GiaTruocThue_VNĐ",
  "Thue_VNĐ",
  "GiaSauThue_VNĐ"
]);

function isBlankDisplayValue(value) {
  return value === "";
}

function isMissingDisplayValue(value) {
  return value === "Không có" || value === "Không có dữ liệu";
}

function isTypedColumn(column) {
  return DATE_COLUMNS.has(column) ||
    BIT_COLUMNS.has(column) ||
    INTEGER_COLUMNS.has(column) ||
    DECIMAL_COLUMNS.has(column);
}

function tablePath(tableName) {
  return quoteSqlPath(DB_CONFIG.schema, tableName);
}

function normalizeDate(value) {
  if (value === null || value === undefined || isBlankDisplayValue(value) || isMissingDisplayValue(value)) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const normalized = String(value).replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeBit(value) {
  if (value === null || value === undefined || isBlankDisplayValue(value) || isMissingDisplayValue(value)) {
    return null;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value === 1;
  }
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no"].includes(normalized)) {
    return false;
  }
  return null;
}

function normalizeNumber(value) {
  if (value === null || value === undefined || isBlankDisplayValue(value) || isMissingDisplayValue(value)) {
    return null;
  }
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
}

export function normalizeForeignKeyValue(value) {
  if (value === null || value === undefined || isBlankDisplayValue(value) || isMissingDisplayValue(value)) {
    return null;
  }
  return value;
}

export function normalizeSqlValue(column, value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (isTypedColumn(column) && (isBlankDisplayValue(value) || isMissingDisplayValue(value))) {
    return null;
  }
  if (DATE_COLUMNS.has(column)) {
    return normalizeDate(value);
  }
  if (BIT_COLUMNS.has(column)) {
    return normalizeBit(value);
  }
  if (INTEGER_COLUMNS.has(column) || DECIMAL_COLUMNS.has(column)) {
    return normalizeNumber(value);
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  if (isMissingDisplayValue(value)) {
    return "Không có dữ liệu";
  }
  return String(value);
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
  if (column === "KhoiLuong") {
    return sql.Decimal(18, 4);
  }
  if (DECIMAL_COLUMNS.has(column)) {
    return sql.Decimal(18, 2);
  }
  return sql.NVarChar(sql.MAX);
}

function columnsForRow(row, identityColumn) {
  return Object.keys(row).filter((column) => column !== identityColumn && row[column] !== undefined);
}

function insertSql(tableName, columns, identityColumn) {
  const quotedColumns = columns.map((column) => quoteSqlIdentifier(column, "column name"));
  const parameters = columns.map((_, index) => `@p${index}`);
  const outputClause = identityColumn
    ? `OUTPUT INSERTED.${quoteSqlIdentifier(identityColumn, "identity column")} AS [inserted_id]\n`
    : "";
  return `
INSERT INTO ${tablePath(tableName)} (${quotedColumns.join(", ")})
${outputClause}
VALUES (${parameters.join(", ")});
`;
}

function remapForeignKeys(tableName, row, identityMaps) {
  const remap = FK_ID_COLUMNS[tableName] ?? {};
  const prepared = { ...row };

  for (const [column, mapKey] of Object.entries(remap)) {
    prepared[column] = normalizeForeignKeyValue(prepared[column]);
    if (prepared[column] === null) {
      continue;
    }
    const mapped = identityMaps[mapKey]?.get(String(prepared[column]));
    if (mapped === undefined) {
      throw new Error(`Missing generated identity for ${tableName}.${column}: ${prepared[column]}`);
    }
    prepared[column] = mapped;
  }

  return prepared;
}

async function insertRow(transaction, tableName, row, identityMaps) {
  const identityColumn = IDENTITY_COLUMNS[tableName];
  const prepared = remapForeignKeys(tableName, row, identityMaps);
  const columns = columnsForRow(prepared, identityColumn);
  if (columns.length === 0) {
    return null;
  }

  const request = new sql.Request(transaction);
  columns.forEach((column, index) => {
    request.input(`p${index}`, inputType(column), normalizeSqlValue(column, prepared[column]));
  });
  const result = await request.query(insertSql(tableName, columns, identityColumn));
  return result.recordset?.[0]?.inserted_id ?? null;
}

async function insertTableRows(transaction, tableName, rows, identityMaps) {
  if (!rows?.length) {
    return 0;
  }

  const identityColumn = IDENTITY_COLUMNS[tableName];
  if (identityColumn) {
    identityMaps[identityColumn] ??= new Map();
  }

  for (const row of rows) {
    const oldIdentity = identityColumn ? row[identityColumn] : null;
    const insertedIdentity = await insertRow(transaction, tableName, row, identityMaps);
    if (identityColumn && oldIdentity !== null && oldIdentity !== undefined) {
      identityMaps[identityColumn].set(String(oldIdentity), insertedIdentity);
    }
  }

  return rows.length;
}

async function countTableRows(pool, tableName) {
  const result = await pool.request().query(`SELECT COUNT_BIG(*) AS [row_count] FROM ${tablePath(tableName)};`);
  return Number(result.recordset[0]?.row_count ?? 0);
}

async function assertBusinessTablesEmpty(pool, tables) {
  const counts = {};
  for (const tableName of tables) {
    counts[tableName] = await countTableRows(pool, tableName);
  }
  const nonEmptyTables = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([tableName, count]) => ({ tableName, count }));

  if (nonEmptyTables.length > 0) {
    throw new Error(
      `Procurement crawl import requires empty business tables. Non-empty tables: ${JSON.stringify(nonEmptyTables)}`
    );
  }
}

async function readCrawlImportGroup(groupKey) {
  const { input, mapped } = await mapProcurementCrawlGroup(groupKey);
  return {
    source: "crawl",
    sourceFiles: {
      metadataPath: input.metadataPath,
      detailPath: input.detailPath,
      contractorResultPath: input.contractorResultPath
    },
    mapped
  };
}

async function readImportGroup(groupKey) {
  return readCrawlImportGroup(groupKey);
}

async function importMappedRows({ transaction, mapped, identityMaps, logger }) {
  const inserted = {};

  for (const tableName of PROCUREMENT_CRAWL_IMPORT_ORDER) {
    const rows = mapped.tables[tableName] ?? [];
    inserted[tableName] = await insertTableRows(transaction, tableName, rows, identityMaps);
    await logger.info("procurement crawl table inserted", {
      sourceGroup: mapped.sourceGroup ?? null,
      tableName,
      rows: inserted[tableName]
    });
  }

  return inserted;
}

function mergeInsertedTotals(totals, inserted) {
  for (const [tableName, count] of Object.entries(inserted)) {
    totals[tableName] = (totals[tableName] ?? 0) + count;
  }
}

export async function importProcurementCrawlGroups(groupKeys) {
  const normalizedGroupKeys = [...groupKeys];
  if (normalizedGroupKeys.length === 0) {
    throw new Error("At least one procurement group is required.");
  }
  normalizedGroupKeys.forEach(assertValidProcurementGroup);

  const logger = await createJobLogFile("db-import-procurement", FLOW_LOG_CONTEXTS.procurementImport);
  const startedAt = logger.startedAt;
  const importGroups = [];
  for (const groupKey of normalizedGroupKeys) {
    importGroups.push({ groupKey, ...(await readImportGroup(groupKey)) });
  }

  const pool = await createSqlPool(DB_CONFIG.database);
  const transaction = new sql.Transaction(pool);
  const insertedTotals = {};
  const groups = [];

  await logger.info("procurement crawl import started", {
    database: DB_CONFIG.database,
    schema: DB_CONFIG.schema,
    groups: normalizedGroupKeys,
    source: "crawl",
    sourceFiles: importGroups.map(({ sourceFiles }) => sourceFiles)
  });

  try {
    await assertBusinessTablesEmpty(pool, PROCUREMENT_DB_TABLES);
    await transaction.begin();

    for (const { groupKey, source, sourceFiles, mapped } of importGroups) {
      const inserted = await importMappedRows({
        transaction,
        mapped,
        identityMaps: {},
        logger
      });
      mergeInsertedTotals(insertedTotals, inserted);
      groups.push({ groupKey, source, sourceFiles, inserted });
      await logger.info("procurement crawl group inserted", {
        groupKey,
        source,
        sourceFiles,
        inserted
      });
    }

    await transaction.commit();

    const finishedAt = new Date();
    const summary = {
      logFile: logger.filePath,
      database: DB_CONFIG.database,
      schema: DB_CONFIG.schema,
      groups,
      inserted: insertedTotals,
      speed: durationSummary(startedAt, finishedAt)
    };
    await logger.info("procurement crawl import finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    if (transaction._aborted !== true) {
      try {
        await transaction.rollback();
      } catch {
        // Ignore rollback errors so the original import error is preserved.
      }
    }
    await logger.error("procurement crawl import failed", {
      groups: normalizedGroupKeys,
      error: errorSummary(error)
    });
    await writeJobResult(logger, "failed", {
      groups: normalizedGroupKeys,
      ...durationSummary(startedAt),
      error: errorSummary(error)
    });
    throw error;
  } finally {
    await pool.close();
  }
}

export async function importProcurementCrawlGroup(groupKey = DEFAULT_PROCUREMENT_GROUP) {
  return importProcurementCrawlGroups([groupKey]);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const groupKeys = resolveProcurementGroups(process.argv[2]);
  importProcurementCrawlGroups(groupKeys)
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      console.error(`Procurement crawl import failed: ${error.message}`);
      process.exitCode = 1;
    });
}
