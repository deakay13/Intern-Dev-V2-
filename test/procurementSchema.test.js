import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createProcurementSchemaSql,
  procurementTableNames
} from "../src/db/procurementSchema.js";

test("procurement schema contains the tables from the diagram", () => {
  const tables = procurementTableNames();
  const sql = createProcurementSchemaSql({
    schema: "dbo"
  });

  for (const table of Object.values(tables)) {
    assert.match(sql, new RegExp(`CREATE TABLE \\[dbo\\]\\.\\[${table}\\]`));
  }
});

test("procurement schema does not create foreign keys yet", () => {
  const sql = createProcurementSchemaSql({
    schema: "dbo"
  });

  assert.doesNotMatch(sql, /FOREIGN KEY/);
  assert.doesNotMatch(sql, /ALTER TABLE/);
});

test("procurement schema uses requested columns for top-level tables", () => {
  const sql = createProcurementSchemaSql({
    schema: "dbo"
  });

  assert.match(sql, /\[THONG_BAO_MOI_THAU\][\s\S]*Id BIGINT IDENTITY\(1,1\) NOT NULL/);
  assert.match(sql, /\[THONG_BAO_MOI_THAU\][\s\S]*IdTTC BIGINT NULL/);
  assert.match(sql, /\[THONG_BAO_MOI_THAU\][\s\S]*IdHSMT BIGINT NULL/);
  assert.match(sql, /\[HO_SO_MOI_THAU\][\s\S]*Phan2YeuCauKyThuat NVARCHAR\(MAX\) NULL/);
  assert.match(sql, /\[THONG_TIN_CHUNG\][\s\S]*IdTTGT BIGINT NULL/);
  assert.match(sql, /\[THONG_TIN_CHUNG\][\s\S]*idTTCKHLCNT BIGINT NULL/);
  assert.match(sql, /\[THONG_TIN_CO_BAN\][\s\S]*MaTbmt NVARCHAR\(100\) NULL/);
  assert.match(sql, /\[THONG_TIN_CO_BAN\][\s\S]*NgayDangTaiThau DATETIME2\(3\) NULL/);
  assert.match(sql, /\[TT_CHUNG_KHLCNT\][\s\S]*MaKLCNT NVARCHAR\(100\) NULL/);
  assert.match(sql, /\[THONG_TIN_GOI_THAU\][\s\S]*\[TrongNuoc\/NgoaiNuoc\] NVARCHAR\(50\) NULL/);
  assert.match(sql, /\[THONG_TIN_GOI_THAU\][\s\S]*DonViGiaThau NVARCHAR\(50\) NULL/);
  assert.doesNotMatch(sql, /DonviGiaThau/);
  assert.match(sql, /\[NHA_THAU_TRUNG_THAU\][\s\S]*trangThaiDamPhan NVARCHAR\(200\) NULL/);
  assert.match(sql, /\[NHA_THAU_TRUNG_THAU\][\s\S]*giaDuThauHieuChinh DECIMAL\(18,2\) NULL/);
  assert.match(sql, /\[GIA_TRUNG_THAU_HANG_HOA\][\s\S]*yeuCauKhac NVARCHAR\(MAX\) NULL/);
});
