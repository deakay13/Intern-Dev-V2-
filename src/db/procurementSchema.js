import { DB_CONFIG } from "../config/appConfig.js";
import { quoteSqlPath } from "./sqlIdentifiers.js";

const TABLES = {
  thongBaoMoiThau: "THONG_BAO_MOI_THAU",
  hoSoMoiThau: "HO_SO_MOI_THAU",
  thongTinCoBan: "THONG_TIN_CO_BAN",
  thongTinChung: "THONG_TIN_CHUNG",
  ttChungKhlcnt: "TT_CHUNG_KHLCNT",
  thongTinGoiThau: "THONG_TIN_GOI_THAU",
  thongTinDuThau: "THONG_TIN_DU_THAU",
  thongTinQuyetDinhPheDuyet: "THONG_TIN_QUYET_DINH_PHE_DUYET",
  thongTinChaoGia: "THONG_TIN_CHAO_GIA",
  thongTinHopDong: "THONG_TIN_HOP_DONG",
  diaDiemThgt: "DIA_DIEM_THGT",
  nhaThauTrungThau: "NHA_THAU_TRUNG_THAU",
  giaTrungThauHangHoa: "GIA_TRUNG_THAU_HANG_HOA",
  loThau: "LO_THAU",
  thongTinChiTietHopDong: "THONG_TIN_CHI_TIET_HOP_DONG",
  chuDauTu: "CHU_DAU_TU",
  benMoiThau: "BEN_MOI_THAU",
  nhaThau: "NHA_THAU"
};

function tablePath(table, config = DB_CONFIG) {
  return quoteSqlPath(config.schema, table);
}

function createTableSql(table, columns, primaryKey, config = DB_CONFIG) {
  return `
IF OBJECT_ID(N'${config.schema}.${table}', N'U') IS NULL
BEGIN
  CREATE TABLE ${tablePath(table, config)} (
${columns.map((column) => `    ${column}`).join(",\n")},
    CONSTRAINT PK_${table} PRIMARY KEY CLUSTERED (${primaryKey})
  );
END;
`;
}

export function procurementTableNames() {
  return { ...TABLES };
}

export function createProcurementSchemaSql(config = DB_CONFIG) {
  return `
${createTableSql(TABLES.thongBaoMoiThau, [
  "Id BIGINT IDENTITY(1,1) NOT NULL",
  "IdTTC BIGINT NULL",
  "IdHSMT BIGINT NULL"
], "Id", config)}

${createTableSql(TABLES.hoSoMoiThau, [
  "IdHSMT BIGINT IDENTITY(1,1) NOT NULL",
  "IdTBMT BIGINT NULL",
  "Phan2YeuCauKyThuat NVARCHAR(MAX) NULL",
  "MauDuLieu NVARCHAR(MAX) NULL",
  "FileTaiLieu NVARCHAR(MAX) NULL"
], "IdHSMT", config)}

${createTableSql(TABLES.thongTinChung, [
  "IdTTC BIGINT IDENTITY(1,1) NOT NULL",
  "IdTTGT BIGINT NULL",
  "idTTCKHLCNT BIGINT NULL"
], "IdTTC", config)}

${createTableSql(TABLES.thongTinCoBan, [
  "IdTTCB BIGINT IDENTITY(1,1) NOT NULL",
  "MaTbmt NVARCHAR(100) NULL",
  "NgayDangTaiThau DATETIME2(3) NULL"
], "IdTTCB", config)}

${createTableSql(TABLES.ttChungKhlcnt, [
  "IdTTCKHLCNT BIGINT IDENTITY(1,1) NOT NULL",
  "MaKLCNT NVARCHAR(100) NULL",
  "TenKHLCNT NVARCHAR(MAX) NULL",
  "TenDuAn NVARCHAR(MAX) NULL",
  "LoaiKeHoach NVARCHAR(100) NULL"
], "IdTTCKHLCNT", config)}

${createTableSql(TABLES.thongTinGoiThau, [
  "IdTTGT BIGINT IDENTITY(1,1) NOT NULL",
  "IdDDTHGT BIGINT NULL",
  "IdCDT BIGINT NULL",
  "IdBMT BIGINT NULL",
  "QuyTrinhApDung NVARCHAR(200) NULL",
  "MaGoiThau NVARCHAR(100) NULL",
  "TenGoiThau NVARCHAR(MAX) NULL",
  "ChiTietNguonVon NVARCHAR(MAX) NULL",
  "LinhVucDauThau NVARCHAR(200) NULL",
  "HinhThucLCNT NVARCHAR(200) NULL",
  "LoaiHopDong NVARCHAR(200) NULL",
  "CachThucDT NVARCHAR(200) NULL",
  "GiaDuToanGT DECIMAL(18,2) NULL",
  "DonViGiaDuToanGT NVARCHAR(50) NULL",
  "GiaGT DECIMAL(18,2) NULL",
  "DonViGiaThau NVARCHAR(50) NULL",
  "GiaGTDD DECIMAL(18,2) NULL",
  "DonViGiaGTDD NVARCHAR(50) NULL",
  "[TrongNuoc/NgoaiNuoc] NVARCHAR(50) NULL",
  "PhuongThucLCNT NVARCHAR(200) NULL",
  "ThoiGianThucHienGT INT NULL",
  "DonViThoiGianThucHienGT NVARCHAR(100) NULL",
  "GTcoNhieuPhanLo BIT NULL"
], "IdTTGT", config)}

${createTableSql(TABLES.thongTinDuThau, [
  "IdTTDT BIGINT IDENTITY(1,1) NOT NULL",
  "IdTTGT BIGINT NULL",
  "ThoiDiemDongThau DATETIME2(3) NULL",
  "ThoiDiemMoThau DATETIME2(3) NULL",
  "HieuLucHSMT NVARCHAR(200) NULL",
  "SoTienBaoDam DECIMAL(18,2) NULL",
  "HinhThucBaoDam NVARCHAR(200) NULL"
], "IdTTDT", config)}

${createTableSql(TABLES.thongTinQuyetDinhPheDuyet, [
  "IdTTQDPD BIGINT IDENTITY(1,1) NOT NULL",
  "IdTTGT BIGINT NULL",
  "SoQuyetDinhPD NVARCHAR(200) NULL",
  "TrangThaiPD NVARCHAR(200) NULL",
  "NgayPD DATETIME2(3) NULL",
  "CoQuanBanHanhQD NVARCHAR(MAX) NULL",
  "MaFile NVARCHAR(200) NULL",
  "TenFile NVARCHAR(MAX) NULL"
], "IdTTQDPD", config)}

${createTableSql(TABLES.thongTinChaoGia, [
  "IdTTCG BIGINT IDENTITY(1,1) NOT NULL",
  "IdLoThau BIGINT NULL",
  "ThoiDiemBDCG DATETIME2(3) NULL",
  "ThoiDiemKTCG DATETIME2(3) NULL",
  "GiaDuToanPhanLo DECIMAL(18,2) NULL",
  "GiaTran_VND DECIMAL(18,2) NULL",
  "BuocGia_VND DECIMAL(18,2) NULL"
], "IdTTCG", config)}

${createTableSql(TABLES.thongTinHopDong, [
  "idTTHD BIGINT IDENTITY(1,1) NOT NULL",
  "IdTTGT BIGINT NULL",
  "soHieuHopDong NVARCHAR(200) NULL",
  "ngayKiHopDong DATETIME2(3) NULL",
  "trangThai NVARCHAR(200) NULL"
], "idTTHD", config)}

${createTableSql(TABLES.diaDiemThgt, [
  "IdDDTHGT BIGINT IDENTITY(1,1) NOT NULL",
  "TenQuanHuyen NVARCHAR(200) NULL",
  "TenTinhThanh NVARCHAR(200) NULL",
  "TenPhuongXa NVARCHAR(200) NULL"
], "IdDDTHGT", config)}

${createTableSql(TABLES.nhaThauTrungThau, [
  "IdTTNTTT BIGINT IDENTITY(1,1) NOT NULL",
  "IdTTGT BIGINT NULL",
  "idNT BIGINT NULL",
  "maTbmt NVARCHAR(100) NULL",
  "maPhan NVARCHAR(100) NULL",
  "soLanChaoGia INT NULL",
  "giaDuThau_VND DECIMAL(18,2) NULL",
  "giaTrungThau_VND DECIMAL(18,2) NULL",
  "giaDuThauSauHieuChinh DECIMAL(18,2) NULL",
  "thoiDiemTaoChaoGia DATETIME2(3) NULL",
  "thoiGianCapNhatChaoGia DATETIME2(3) NULL",
  "giaDuThauHieuChinh DECIMAL(18,2) NULL",
  "thoiDiemChaoGia DATETIME2(3) NULL",
  "trangThaiDamPhan NVARCHAR(200) NULL"
], "IdTTNTTT", config)}

${createTableSql(TABLES.giaTrungThauHangHoa, [
  "IdTTGTTHH BIGINT IDENTITY(1,1) NOT NULL",
  "IdTTNTTT BIGINT NULL",
  "tenHangHoa NVARCHAR(MAX) NULL",
  "kyMaHieu NVARCHAR(MAX) NULL",
  "nhanHieu NVARCHAR(MAX) NULL",
  "namSanXuat NVARCHAR(100) NULL",
  "xuatXu NVARCHAR(MAX) NULL",
  "hangSanXuat NVARCHAR(MAX) NULL",
  "thongSoKyThuat NVARCHAR(MAX) NULL",
  "donViTinh NVARCHAR(100) NULL",
  "khoiLuong DECIMAL(18,4) NULL",
  "donGiaTrungThau DECIMAL(18,2) NULL",
  "thanhTien DECIMAL(18,2) NULL",
  "thoiGianGiaoHangSomNhat DATETIME2(3) NULL",
  "thoiGianGiaoHangMuonNhat DATETIME2(3) NULL",
  "diaDiemGiaoHang NVARCHAR(MAX) NULL",
  "yeuCauKhac NVARCHAR(MAX) NULL"
], "IdTTGTTHH", config)}

${createTableSql(TABLES.loThau, [
  "IdLoThau BIGINT IDENTITY(1,1) NOT NULL",
  "IdTTGT BIGINT NULL",
  "MaPhan NVARCHAR(100) NULL",
  "TenPhan NVARCHAR(MAX) NULL"
], "IdLoThau", config)}

${createTableSql(TABLES.thongTinChiTietHopDong, [
  "IdCTHD BIGINT IDENTITY(1,1) NOT NULL",
  "IdTTHD BIGINT NULL",
  "idCDT BIGINT NULL",
  "idNT BIGINT NULL",
  "contractName NVARCHAR(MAX) NULL",
  "contractType NVARCHAR(200) NULL",
  "timeBidding DATETIME2(3) NULL",
  "contractPeriodText NVARCHAR(200) NULL",
  "contractEffectiveDate DATETIME2(3) NULL",
  "priceBefore DECIMAL(18,2) NULL",
  "vatPrice DECIMAL(18,2) NULL",
  "priceAfter DECIMAL(18,2) NULL"
], "IdCTHD", config)}

${createTableSql(TABLES.chuDauTu, [
  "idCDT BIGINT IDENTITY(1,1) NOT NULL",
  "maChuDauTu NVARCHAR(100) NULL",
  "tenChuDauTu NVARCHAR(MAX) NULL",
  "diaChiChuDauTu NVARCHAR(MAX) NULL"
], "idCDT", config)}

${createTableSql(TABLES.benMoiThau, [
  "idBMT BIGINT IDENTITY(1,1) NOT NULL",
  "maBenMoiThau NVARCHAR(100) NULL",
  "tenBenMoiThau NVARCHAR(MAX) NULL"
], "idBMT", config)}

${createTableSql(TABLES.nhaThau, [
  "idNT BIGINT IDENTITY(1,1) NOT NULL",
  "maDinhDanh NVARCHAR(100) NULL",
  "tenNhaThau NVARCHAR(MAX) NULL",
  "diaChiNhaThau NVARCHAR(MAX) NULL"
], "idNT", config)}
`;
}
