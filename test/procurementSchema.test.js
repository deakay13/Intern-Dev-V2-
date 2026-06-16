import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createProcurementSchemaSql,
  procurementTableNames
} from "../src/db/procurementSchema.js";

const TEST_CONFIG = {
  schema: "dbo"
};

function tableSql(sql, tableName) {
  const start = sql.indexOf(`CREATE TABLE [dbo].[${tableName}]`);
  assert.notEqual(start, -1, `Expected ${tableName} table SQL`);

  const end = sql.indexOf("\nEND;", start);
  assert.notEqual(end, -1, `Expected ${tableName} table SQL terminator`);
  return sql.slice(start, end);
}

test("procurement schema contains the tables from the SQL script", () => {
  const tables = procurementTableNames();
  const sql = createProcurementSchemaSql(TEST_CONFIG);

  for (const table of Object.values(tables)) {
    assert.match(sql, new RegExp(`CREATE TABLE \\[dbo\\]\\.\\[${table}\\]`));
  }
});

test("procurement schema uses DB_CONFIG database outside the script", () => {
  const sql = createProcurementSchemaSql(TEST_CONFIG);

  assert.doesNotMatch(sql, /CREATE DATABASE/i);
  assert.doesNotMatch(sql, /USE \[/i);
});

test("procurement schema creates requested columns and constraints", () => {
  const sql = createProcurementSchemaSql(TEST_CONFIG);

  assert.doesNotMatch(sql, /CREATE TABLE \[dbo\]\.\[CachThucDuThau\]/);
  assert.doesNotMatch(sql, /CREATE TABLE \[dbo\]\.\[FilePdfYeuCauKyThuat\]/);
  assert.doesNotMatch(sql, /CREATE TABLE \[dbo\]\.\[ThongTinNhaThauTrungThau\]/);
  assert.doesNotMatch(sql, /CREATE TABLE \[dbo\]\.\[KetQuaChaoGiaTrucTiep\]/);
  assert.match(sql, /\[KetQuaChaoGiaTrucTuyen\][\s\S]*\[GiaDuThau\] DECIMAL\(18,2\) NULL/);
  assert.match(sql, /\[DiaDiem\][\s\S]*\[TenQuanHuyen\] NVARCHAR\(150\) NULL/);
  assert.match(sql, /\[HoSoMoiThau\][\s\S]*\[Phan2YeuCauKyThuat\] NVARCHAR\(MAX\) NULL/);
  assert.match(sql, /\[ThongTinGoiThau\][\s\S]*\[goiThauId\] VARCHAR\(50\) NOT NULL/);
  assert.match(sql, /\[ThongTinGoiThau\][\s\S]*\[chuDauTuId\] INT NULL/);
  assert.match(sql, /\[ThongTinGoiThau\][\s\S]*\[benMoiThauId\] INT NULL/);
  assert.match(sql, /\[ThongTinGoiThau\][\s\S]*\[nhaThauId\] INT NULL/);
  assert.match(sql, /\[ThongTinGoiThau\][\s\S]*\[TenGoiThau\] NVARCHAR\(MAX\) NULL/);
  assert.match(sql, /\[LoThau\][\s\S]*\[MaPhan\] NVARCHAR\(50\) NULL/);
  assert.match(sql, /\[ChuDauTu\][\s\S]*\[MaChuDauTu\] NVARCHAR\(50\) NULL/);
  assert.match(sql, /\[BenMoiThau\][\s\S]*\[MaBenMoiThau\] NVARCHAR\(50\) NULL/);
  assert.match(sql, /\[ThongTinHangHoa\][\s\S]*\[TenHangHoa\] NVARCHAR\(MAX\) NULL/);
  assert.match(sql, /\[ThongTinChungKHLCNT\][\s\S]*\[MaKLCNT\] NVARCHAR\(50\) NULL/);
  assert.match(sql, /\[NhaThau\][\s\S]*\[MaDinhDanh\] NVARCHAR\(50\) NULL/);
  assert.match(sql, /\[ThongTinChuYeuHopDong\][\s\S]*\[SoHieuHopDong\] NVARCHAR\(100\) NULL/);
  assert.match(sql, /\[ThongTinChiTietHopDong\][\s\S]*\[TenHopDong\] NVARCHAR\(MAX\) NULL/);
  assert.match(sql, /\[PipelineRunLog\][\s\S]*\[runLogId\] BIGINT IDENTITY\(1,1\) NOT NULL/);
  assert.match(sql, /\[PipelineStepLog\][\s\S]*\[stepLogId\] BIGINT IDENTITY\(1,1\) NOT NULL/);
  assert.match(sql, /\[PipelineLogCleanup\][\s\S]*\[cleanupId\] BIGINT IDENTITY\(1,1\) NOT NULL/);
  assert.doesNotMatch(sql, /CONSTRAINT UQ_hopdong_goithau UNIQUE NONCLUSTERED \(\[goiThauId\] ASC\)/);
});

test("procurement schema keeps intermediary tables as key-only tables", () => {
  const sql = createProcurementSchemaSql(TEST_CONFIG);
  const thongBao = tableSql(sql, "ThongBaoMoiThau");
  const thongTinChung = tableSql(sql, "ThongTinChung");

  assert.match(thongBao, /\[tbmtId\] VARCHAR\(50\) NOT NULL/);
  assert.match(thongBao, /\[goiThauId\] VARCHAR\(50\) NULL/);
  assert.doesNotMatch(thongBao, /ngay_dang_tai|phien_ban_thay_doi|trang_thai/);
  assert.doesNotMatch(thongBao, /UQ_ThongBaoMoiThau_goiThauId/);

  assert.match(thongTinChung, /\[ttChungId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(thongTinChung, /\[tbmtId\] VARCHAR\(50\) NULL/);
  assert.doesNotMatch(thongTinChung, /ghi_chu_chung/);
  assert.doesNotMatch(thongTinChung, /UQ_ThongTinChung_tbmtId/);
});

test("procurement schema uses mapped columns for requested tables only", () => {
  const sql = createProcurementSchemaSql(TEST_CONFIG);
  const coBan = tableSql(sql, "ThongTinCoBan");
  const ketQuaChaoGia = tableSql(sql, "KetQuaChaoGiaTrucTuyen");
  const ketQuaLuaChon = tableSql(sql, "KetQuaLuaChonNhaThau");
  const khlcnt = tableSql(sql, "ThongTinChungKHLCNT");
  const diaDiem = tableSql(sql, "DiaDiem");
  const goiThau = tableSql(sql, "ThongTinGoiThau");
  const hoSoMoiThau = tableSql(sql, "HoSoMoiThau");
  const duThau = tableSql(sql, "ThongTinDuThau");
  const chaoGia = tableSql(sql, "ThongTinChaoGia");
  const loThau = tableSql(sql, "LoThau");
  const hangHoa = tableSql(sql, "ThongTinHangHoa");
  const chuDauTu = tableSql(sql, "ChuDauTu");
  const benMoiThau = tableSql(sql, "BenMoiThau");
  const nhaThau = tableSql(sql, "NhaThau");
  const pheDuyet = tableSql(sql, "ThongTinQuyetDinhPheDuyet");
  const hopDong = tableSql(sql, "ThongTinChuYeuHopDong");
  const chiTietHopDong = tableSql(sql, "ThongTinChiTietHopDong");

  assert.match(coBan, /\[ttcbId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(coBan, /\[ttChungId\] INT NULL/);
  assert.match(coBan, /\[MaTBMT\] NVARCHAR\(50\) NULL/);
  assert.match(coBan, /\[NgayDangTaiThau\] DATETIME NULL/);
  assert.doesNotMatch(coBan, /ma_e_tbmt|ngay_dang_tai|phien_ban_thay_doi|trang_thai/);
  assert.doesNotMatch(coBan, /\[(maTBMT|ngayDangTaiThau)\]/);

  assert.match(ketQuaChaoGia, /\[kqChaoGiaId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(ketQuaChaoGia, /\[goiThauId\] VARCHAR\(50\) NULL/);
  assert.match(ketQuaChaoGia, /\[GiaDuThau\] DECIMAL\(18,2\) NULL/);
  assert.match(ketQuaChaoGia, /\[GiaDuThauCuoiCung\] DECIMAL\(18,2\) NULL/);
  assert.match(ketQuaChaoGia, /\[ThoiGianChaoGiaCuoiCung\] DATETIME NULL/);
  assert.match(ketQuaChaoGia, /\[SoLanChaoGia\] INT NULL/);
  assert.doesNotMatch(ketQuaChaoGia, /ten_nha_thau_chao_gia|gia_chao_thap_nhat|thoi_diem_ghi_nhan/);
  assert.doesNotMatch(ketQuaChaoGia, /UQ_KetQuaChaoGiaTruc/);

  assert.match(ketQuaLuaChon, /\[kqId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(ketQuaLuaChon, /\[goiThauId\] VARCHAR\(50\) NULL/);
  assert.match(ketQuaLuaChon, /\[NgayPD\] DATETIME NULL/);
  assert.match(ketQuaLuaChon, /\[TrangThaiPD\] NVARCHAR\(50\) NULL/);
  assert.match(ketQuaLuaChon, /\[DonGiaTrungThau\] DECIMAL\(18,2\) NULL/);
  assert.match(ketQuaLuaChon, /\[ThanhTien\] DECIMAL\(18,2\) NULL/);
  assert.doesNotMatch(
    ketQuaLuaChon,
    /ngay_phe_duyet|trang_thai_phe_duyet|co_quan_phe_duyet|so_quyet_dinh_phe_duyet|file_pdf_quyet_dinh_phe_duyet|trang_thai_dang_tai_kq|ngay_dang_tai_kq/
  );

  assert.match(khlcnt, /\[ttKhlcntId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(khlcnt, /\[ttChungId\] INT NULL/);
  assert.match(khlcnt, /\[MaKLCNT\] NVARCHAR\(50\) NULL/);
  assert.match(khlcnt, /\[TenKHLCNT\] NVARCHAR\(MAX\) NULL/);
  assert.match(khlcnt, /\[TenDuAn\] NVARCHAR\(MAX\) NULL/);
  assert.match(khlcnt, /\[LoaiKeHoach\] NVARCHAR\(100\) NULL/);
  assert.doesNotMatch(khlcnt, /ma_khlcnt|phan_loai_khlcnt|ten_du_an_du_toan_mua_sam/);
  assert.doesNotMatch(khlcnt, /\[(maKLCNT|tenKHLCNT|tenDuAn|loaiKeHoach)\]/);

  assert.match(diaDiem, /\[diaDiemId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(diaDiem, /\[goiThauId\] VARCHAR\(50\) NOT NULL/);
  assert.match(diaDiem, /\[TenQuanHuyen\] NVARCHAR\(150\) NULL/);
  assert.match(diaDiem, /\[TenTinhThanh\] NVARCHAR\(100\) NULL/);
  assert.match(diaDiem, /\[TenPhuongXa\] NVARCHAR\(150\) NULL/);
  assert.doesNotMatch(diaDiem, /tinh_thanh|quan_huyen|dia_chi_chi_tiet/);

  assert.match(goiThau, /\[goiThauId\] VARCHAR\(50\) NOT NULL/);
  assert.match(goiThau, /\[chuDauTuId\] INT NULL/);
  assert.match(goiThau, /\[benMoiThauId\] INT NULL/);
  assert.match(goiThau, /\[nhaThauId\] INT NULL/);
  assert.match(goiThau, /\[QuyTrinhApDung\] NVARCHAR\(255\) NULL/);
  assert.match(goiThau, /\[MaGoiThau\] NVARCHAR\(50\) NULL/);
  assert.match(goiThau, /\[TenGoiThau\] NVARCHAR\(MAX\) NULL/);
  assert.match(goiThau, /\[ChiTietNguonVon\] NVARCHAR\(MAX\) NULL/);
  assert.match(goiThau, /\[LinhVucDauThau\] NVARCHAR\(100\) NULL/);
  assert.match(goiThau, /\[TrangThaiThongBao\] NVARCHAR\(50\) NULL/);
  assert.match(goiThau, /\[HinhThucLCNT\] NVARCHAR\(255\) NULL/);
  assert.match(goiThau, /\[LoaiHopDong\] NVARCHAR\(100\) NULL/);
  assert.match(goiThau, /\[GiaDuToanGT\] DECIMAL\(18,2\) NULL/);
  assert.match(goiThau, /\[DonViGiaDuToanGT\] NVARCHAR\(50\) NULL/);
  assert.match(goiThau, /\[GiaGT\] DECIMAL\(18,2\) NULL/);
  assert.match(goiThau, /\[DonViGiaThau\] NVARCHAR\(50\) NULL/);
  assert.match(goiThau, /\[GiaGTDD\] DECIMAL\(18,2\) NULL/);
  assert.match(goiThau, /\[DonViGiaGTDD\] NVARCHAR\(50\) NULL/);
  assert.match(goiThau, /\[TrongNuocHoacNgoaiNuoc\] BIT NULL/);
  assert.match(goiThau, /\[PhuongThucLCNT\] NVARCHAR\(100\) NULL/);
  assert.match(goiThau, /\[ThoiGianThucHienGT\] INT NULL/);
  assert.match(goiThau, /\[DonViThoiGianThucHienGT\] NVARCHAR\(50\) NULL/);
  assert.match(goiThau, /\[GTCoNhieuPhanLo\] BIT NULL/);
  assert.doesNotMatch(
    goiThau,
    /\[(ten_goi_thau|chu_dau_tu|chi_tiet_nguon_von|linh_vuc|hinh_thuc_lcnt|dau_thau_qua_mang|gia_goi_thau_cong_bo)\]/
  );

  assert.match(hoSoMoiThau, /\[hsmtId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(hoSoMoiThau, /\[tbmtId\] VARCHAR\(50\) NULL/);
  assert.match(hoSoMoiThau, /\[Phan2YeuCauKyThuat\] NVARCHAR\(MAX\) NULL/);
  assert.match(hoSoMoiThau, /\[MauDuLieu\] NVARCHAR\(MAX\) NULL/);
  assert.match(hoSoMoiThau, /\[FileTaiLieu\] NVARCHAR\(MAX\) NULL/);

  assert.match(duThau, /\[ThoiDiemDongThau\] DATETIME NULL/);
  assert.match(duThau, /\[ThoiDiemMoThau\] DATETIME NULL/);
  assert.match(duThau, /\[HieuLucHSMT\] NVARCHAR\(100\) NULL/);
  assert.match(duThau, /\[DonViHieuLucHSMT\] NVARCHAR\(50\) NULL/);
  assert.match(duThau, /\[SoTienBaoDam\] DECIMAL\(18,2\) NULL/);
  assert.match(duThau, /\[HinhThucBaoDam\] NVARCHAR\(255\) NULL/);
  assert.match(duThau, /\[HinhThucDT\] BIT NULL/);
  assert.doesNotMatch(duThau, /thoi_diem_bat_dau_chao_gia|thoi_diem_ket_thuc_chao_gia|gia_tran|buoc_gia/);
  assert.doesNotMatch(duThau, /\[(thoiDiemDongThau|thoiDiemMoThau|hieuLucHSMT|soTienBaoDam)\]/);

  assert.match(chaoGia, /\[ttChaoGiaId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(chaoGia, /\[ttChungId\] INT NULL/);
  assert.match(chaoGia, /\[loThauId\] INT NULL/);
  assert.match(chaoGia, /\[ThoiDiemBDCG\] DATETIME NULL/);
  assert.match(chaoGia, /\[ThoiDiemKTCG\] DATETIME NULL/);
  assert.match(chaoGia, /\[GiaDuToanPhanLo\] DECIMAL\(18,2\) NULL/);
  assert.match(chaoGia, /\[GiaTranVND\] DECIMAL\(18,2\) NULL/);
  assert.match(chaoGia, /\[BuocGiaVND\] DECIMAL\(18,2\) NULL/);
  assert.doesNotMatch(chaoGia, /thoi_diem_bat_dau_chao_gia|thoi_diem_ket_thuc_chao_gia|gia_tran|buoc_gia|hieu_luc_cua_don_du_thau/);

  assert.match(loThau, /\[loThauId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(loThau, /\[MaPhan\] NVARCHAR\(50\) NULL/);
  assert.match(loThau, /\[TenPhan\] NVARCHAR\(MAX\) NULL/);

  assert.match(hangHoa, /\[hangHoaId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(hangHoa, /\[ttChungId\] INT NULL/);
  assert.match(hangHoa, /\[TenHangHoa\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[KyMaHieu\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[NhanHieu\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[NamSanXuat\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[XuatXu\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[HangSanXuat\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[ThongSoKyThuat\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[DonViTinh\] NVARCHAR\(100\) NULL/);
  assert.match(hangHoa, /\[KhoiLuong\] DECIMAL\(18,4\) NULL/);
  assert.match(hangHoa, /\[ThoiGianGiaoHangSomNhat\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[ThoiGianGiaoHangMuonNhat\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[DiaDiemGiaoHang\] NVARCHAR\(MAX\) NULL/);
  assert.match(hangHoa, /\[YeuCauKhac\] NVARCHAR\(MAX\) NULL/);
  assert.doesNotMatch(hangHoa, /\[DonGiaTrungThau\]/);
  assert.doesNotMatch(hangHoa, /goiThauId|nha_thau_trung_thau|ten_hang_hoa|don_vi_tinh|khoi_luong|ky_ma_hieu|nhan_hieu|nam_san_xuat|xuat_xu|hang_san_xuat|thong_so_ky_thuat/);

  assert.match(chuDauTu, /\[chuDauTuId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(chuDauTu, /\[MaChuDauTu\] NVARCHAR\(50\) NULL/);
  assert.match(chuDauTu, /\[TenChuDauTu\] NVARCHAR\(500\) NULL/);

  assert.match(benMoiThau, /\[benMoiThauId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(benMoiThau, /\[MaBenMoiThau\] NVARCHAR\(50\) NULL/);
  assert.match(benMoiThau, /\[TenBenMoiThau\] NVARCHAR\(500\) NULL/);

  assert.match(nhaThau, /\[nhaThauId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(nhaThau, /\[MaDinhDanh\] NVARCHAR\(50\) NULL/);
  assert.match(nhaThau, /\[TenNhaThau\] NVARCHAR\(500\) NULL/);

  assert.match(pheDuyet, /\[SoQuyetDinhPD\] NVARCHAR\(100\) NULL/);
  assert.match(pheDuyet, /\[CoQuanBanHanhQD\] NVARCHAR\(255\) NULL/);
  assert.match(pheDuyet, /\[MaFile\] NVARCHAR\(100\) NULL/);
  assert.match(pheDuyet, /\[TenFile\] NVARCHAR\(255\) NULL/);
  assert.doesNotMatch(pheDuyet, /chi_phi_du_phong_pt/);
  assert.doesNotMatch(pheDuyet, /\[(TrangThaiPD|NgayPD)\]/);
  assert.doesNotMatch(pheDuyet, /\[(soQuyetDinhPD|coQuanBanHanhQD)\]/);

  assert.match(hopDong, /\[hopDongId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(hopDong, /\[goiThauId\] VARCHAR\(50\) NULL/);
  assert.match(hopDong, /\[SoHieuHopDong\] NVARCHAR\(100\) NULL/);
  assert.match(hopDong, /\[NgayKiHopDong\] DATETIME NULL/);
  assert.match(hopDong, /\[TrangThaihopDong\] NVARCHAR\(100\) NULL/);
  assert.doesNotMatch(hopDong, /loai_hop_dong|thoi_gian_thuc_hien_goi_thau|chi_tiet_cam_ket_thoi_gian/);

  assert.match(chiTietHopDong, /\[ctHopDongId\] INT IDENTITY\(1,1\) NOT NULL/);
  assert.match(chiTietHopDong, /\[hopDongId\] INT NULL/);
  assert.match(chiTietHopDong, /\[TenHopDong\] NVARCHAR\(MAX\) NULL/);
  assert.match(chiTietHopDong, /\[LoaiHopDong\] NVARCHAR\(100\) NULL/);
  assert.match(chiTietHopDong, /\[ThoiGianThucHienGoiThau\] NVARCHAR\(100\) NULL/);
  assert.match(chiTietHopDong, /\[ThoiGianThucHienHopDong\] NVARCHAR\(MAX\) NULL/);
  assert.match(chiTietHopDong, /\[NgayHopDongHieuLuc\] DATETIME NULL/);
  assert.match(chiTietHopDong, /\[GiaTruocThue_VNĐ\] DECIMAL\(18,2\) NULL/);
  assert.match(chiTietHopDong, /\[Thue_VNĐ\] DECIMAL\(18,2\) NULL/);
  assert.match(chiTietHopDong, /\[GiaSauThue_VNĐ\] DECIMAL\(18,2\) NULL/);
});

test("procurement schema migrates existing contract summary columns", () => {
  const sql = createProcurementSchemaSql(TEST_CONFIG);

  assert.match(sql, /ALTER TABLE \[dbo\]\.\[ThongTinChuYeuHopDong\] ADD \[SoHieuHopDong\] NVARCHAR\(100\) NULL/);
  assert.match(sql, /ALTER TABLE \[dbo\]\.\[ThongTinChuYeuHopDong\] ADD \[NgayKiHopDong\] DATETIME NULL/);
  assert.match(sql, /ALTER TABLE \[dbo\]\.\[ThongTinChuYeuHopDong\] ADD \[TrangThaihopDong\] NVARCHAR\(100\) NULL/);
  assert.match(sql, /ALTER TABLE \[dbo\]\.\[ThongTinGoiThau\] ADD \[TrangThaiThongBao\] NVARCHAR\(50\) NULL/);
  assert.match(sql, /ALTER TABLE \[dbo\]\.\[ThongTinChuYeuHopDong\] DROP CONSTRAINT \[UQ_hopdong_goithau\]/);
  assert.match(sql, /ALTER TABLE \[dbo\]\.\[ThongTinChuYeuHopDong\] DROP COLUMN \[loai_hop_dong\]/);
  assert.match(sql, /ALTER TABLE \[dbo\]\.\[ThongTinChuYeuHopDong\] DROP COLUMN \[thoi_gian_thuc_hien_goi_thau\]/);
  assert.match(sql, /ALTER TABLE \[dbo\]\.\[ThongTinChuYeuHopDong\] DROP COLUMN \[chi_tiet_cam_ket_thoi_gian\]/);
});

test("procurement schema creates foreign keys from the SQL script", () => {
  const sql = createProcurementSchemaSql(TEST_CONFIG);

  assert.match(sql, /CONSTRAINT \[FK_ThongTinChung_ThongBaoMoiThau\]/);
  assert.match(sql, /REFERENCES \[dbo\]\.\[ThongBaoMoiThau\] \(\[tbmtId\]\)/);
  assert.match(sql, /CONSTRAINT \[FK_DiaDiem_ThongTinGoiThau\]/);
  assert.match(sql, /CONSTRAINT \[FK_ThongTinChungKHLCNT_ThongTinChung\]/);
  assert.match(sql, /CONSTRAINT \[FK_ThongTinChaoGia_LoThau\]/);
  assert.match(sql, /CONSTRAINT \[FK_ThongTinGoiThau_ChuDauTu\]/);
  assert.match(sql, /CONSTRAINT \[FK_ThongTinGoiThau_BenMoiThau\]/);
  assert.match(sql, /CONSTRAINT \[FK_ThongTinGoiThau_NhaThau\]/);
  assert.match(sql, /CONSTRAINT \[FK_KetQuaChaoGiaTrucTuyen_ThongTinGoiThau\]/);
  assert.match(sql, /CONSTRAINT \[FK_ThongTinChuYeuHopDong_ThongTinGoiThau\]/);
  assert.match(sql, /CONSTRAINT \[FK_ThongTinChiTietHopDong_ThongTinChuYeuHopDong\]/);
  assert.match(sql, /CONSTRAINT \[FK_PipelineStepLog_PipelineRunLog\]/);
  assert.doesNotMatch(sql, /FK_ThongTinNhaThauTrungThau_KetQuaLuaChonNhaThau/);
  assert.doesNotMatch(sql, /FK_KetQuaChaoGiaTrucTiep_ThongTinGoiThau/);
  assert.match(sql, /ON DELETE CASCADE/);
});
