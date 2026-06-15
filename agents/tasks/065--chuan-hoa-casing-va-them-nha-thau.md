# Chuẩn hóa casing cột và thêm bảng NhaThau

## Mục tiêu

- Sửa casing tên cột theo danh sách người dùng chốt.
- Thêm bảng và mapping còn thiếu `NhaThau`.
- Reset schema nghiệp vụ trên database `WareHouseV2`.
- Liệt kê các bảng nghiệp vụ còn chưa có mapping trong toàn bộ schema hiện tại.

## Thay đổi schema

- `ThongTinCoBan`:
  - `maTBMT` -> `MaTBMT`
  - `ngayDangTaiThau` -> `NgayDangTaiThau`
- `ThongTinChungKHLCNT`:
  - `maKLCNT` -> `MaKLCNT`
  - `tenKHLCNT` -> `TenKHLCNT`
  - `tenDuAn` -> `TenDuAn`
  - `loaiKeHoach` -> `LoaiKeHoach`
- `ThongTinDuThau`:
  - `thoiDiemDongThau` -> `ThoiDiemDongThau`
  - `thoiDiemMoThau` -> `ThoiDiemMoThau`
  - `hieuLucHSMT` -> `HieuLucHSMT`
  - `soTienBaoDam` -> `SoTienBaoDam`
- `ThongTinQuyetDinhPheDuyet`:
  - `soQuyetDinhPD` -> `SoQuyetDinhPD`
  - `coQuanBanHanhQD` -> `CoQuanBanHanhQD`
- Thêm bảng `NhaThau`:
  - `nha_thau_id`
  - `MaDinhDanh`
  - `TenNhaThau`

## Mapping đã cập nhật

- `ThongTinCoBan`:
  - `notifyNo -> MaTBMT`
  - `originalPublicDate -> NgayDangTaiThau`
- `ThongTinChungKHLCNT`:
  - `planNo -> MaKLCNT`
  - `planName -> TenKHLCNT`
  - `projectName/pName -> TenDuAn`
  - `planType -> LoaiKeHoach`
- `ThongTinDuThau`:
  - `bidCloseDate -> ThoiDiemDongThau`
  - `bidOpenDate -> ThoiDiemMoThau`
  - `bidValidityPeriod -> HieuLucHSMT`
  - `guaranteeValue/bidGuaranteeValue -> SoTienBaoDam`
- `ThongTinQuyetDinhPheDuyet`:
  - `decisionNo -> SoQuyetDinhPD`
  - `decisionAgency -> CoQuanBanHanhQD`
- `NhaThau`:
  - `contractorCode -> MaDinhDanh`
  - `contractorName -> TenNhaThau`

## Các bảng trong danh sách người dùng đã có mapping

- `ThongTinCoBan`
- `ThongTinChungKHLCNT`
- `ThongTinDuThau`
- `ThongTinQuyetDinhPheDuyet`
- `ThongTinChaoGia`
- `LoThau`
- `ThongTinHangHoa`
- `ChuDauTu`
- `BenMoiThau`
- `NhaThau`
- `DiaDiem`
- `ThongTinGoiThau`
- `HoSoMoiThau`

## Các bảng nghiệp vụ còn chưa có mapping

- `CachThucDuThau`
- `FilePdfYeuCauKyThuat`
- `KetQuaChaoGiaTrucTiep`
- `KetQuaLuaChonNhaThau`
- `ThongBaoMoiThau`
- `ThongTinChung`
- `ThongTinChuYeuHopDong`
- `ThongTinNhaThauTrungThau`

## File đã thay đổi

- `src/db/procurementSchema.js`
- `src/db/procurementFieldMapping.js`
- `test/procurementSchema.test.js`
- `test/procurementFieldMapping.test.js`
- `README.md`

## Xác minh

- Đã chạy `npm test`.
- Kết quả: 17/17 test pass.
- Đã chạy `npm run db:reset:procurement-schema`.
- Database: `WareHouseV2`.
- Log reset: `src/data/log/db-reset-procurement-schema-2026-06-03T06-04-49-534Z.log`.
- Query metadata xác nhận:
  - `ThongTinCoBan` có `MaTBMT`, `NgayDangTaiThau`.
  - `ThongTinChungKHLCNT` có `MaKLCNT`, `TenKHLCNT`, `TenDuAn`, `LoaiKeHoach`.
  - `ThongTinDuThau` có `ThoiDiemDongThau`, `ThoiDiemMoThau`, `HieuLucHSMT`, `SoTienBaoDam`.
  - `ThongTinQuyetDinhPheDuyet` có `SoQuyetDinhPD`, `CoQuanBanHanhQD`.
  - `NhaThau` có `MaDinhDanh`, `TenNhaThau`.
  - Số bảng nghiệp vụ hiện kiểm tra được: 21.

## Rủi ro còn lại

- Các bảng chưa có mapping vẫn chưa thể import dữ liệu sạch cho đến khi có source field tương ứng.
- `NhaThau` hiện chưa có FK vì người dùng chưa chỉ định bảng liên kết.
- Reset schema đã xóa dữ liệu trong các bảng nghiệp vụ, bảng raw/import vẫn được giữ lại.
