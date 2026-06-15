import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeSqlValue,
  normalizeForeignKeyValue,
  PROCUREMENT_CRAWL_IMPORT_ORDER
} from "../src/db/importProcurementCrawlGroup.js";

test("normalizes procurement crawl values for SQL parameters", () => {
  const normalizedDate = normalizeSqlValue("NgayPD", "2026-05-18T01:28:35.000+0000");

  assert.equal(normalizedDate instanceof Date, true);
  assert.equal(normalizedDate.toISOString(), "2026-05-18T01:28:35.000Z");
  assert.equal(normalizeSqlValue("NgayPD", "1 ngày"), null);
  assert.equal(normalizeSqlValue("TrongNuocHoacNgoaiNuoc", 1), true);
  assert.equal(normalizeSqlValue("GTCoNhieuPhanLo", 0), false);
  assert.equal(normalizeSqlValue("GiaGT", "618667400"), 618667400);
  assert.equal(normalizeSqlValue("NgayKiHopDong", "2026-06-06T08:00:00.000Z") instanceof Date, true);
  assert.equal(normalizeSqlValue("GiaSauThue_VNĐ", "110000"), 110000);
  assert.equal(normalizeSqlValue("GiaGT", "Không có"), null);
  assert.equal(normalizeSqlValue("GiaGT", "Không có dữ liệu"), null);
  assert.equal(normalizeSqlValue("SoQuyetDinhPD", "Không có"), "Không có dữ liệu");
  assert.equal(normalizeSqlValue("SoQuyetDinhPD", "Không có dữ liệu"), "Không có dữ liệu");
  assert.equal(normalizeSqlValue("SoQuyetDinhPD", null), null);
  assert.equal(normalizeSqlValue("SoQuyetDinhPD", ""), "");
});

test("normalizes crawl foreign key placeholders before identity remap", () => {
  assert.equal(normalizeForeignKeyValue(null), null);
  assert.equal(normalizeForeignKeyValue(undefined), null);
  assert.equal(normalizeForeignKeyValue(""), null);
  assert.equal(normalizeForeignKeyValue("Không có dữ liệu"), null);
  assert.equal(normalizeForeignKeyValue(12), 12);
});

test("imports procurement crawl parent tables before child tables", () => {
  const position = Object.fromEntries(
    PROCUREMENT_CRAWL_IMPORT_ORDER.map((tableName, index) => [tableName, index])
  );

  assert.equal(position.ChuDauTu < position.ThongTinGoiThau, true);
  assert.equal(position.BenMoiThau < position.ThongTinGoiThau, true);
  assert.equal(position.ThongTinGoiThau < position.ThongBaoMoiThau, true);
  assert.equal(position.ThongBaoMoiThau < position.ThongTinChung, true);
  assert.equal(position.ThongTinChung < position.ThongTinCoBan, true);
  assert.equal(position.LoThau < position.ThongTinChaoGia, true);
  assert.equal(position.ThongTinChung < position.ThongTinChaoGia, true);
  assert.equal(position.ThongTinGoiThau < position.KetQuaLuaChonNhaThau, true);
  assert.equal(position.ThongTinGoiThau < position.ThongTinChuYeuHopDong, true);
  assert.equal(position.ThongTinChuYeuHopDong < position.ThongTinChiTietHopDong, true);
});
