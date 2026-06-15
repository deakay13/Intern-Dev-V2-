# Cập nhật DiaDiem, ThongTinGoiThau và HoSoMoiThau

## Mục tiêu

- Tiếp tục cập nhật schema theo mapping người dùng gửi.
- Xóa cột nghiệp vụ cũ trong các bảng được gửi, trừ khóa chính và khóa ngoại đang liên kết.
- Đổi bảng địa điểm sang `DiaDiem` và nối về `ThongTinGoiThau`.

## Thay đổi schema

- Đổi bảng `DiaDiemThucHien` thành `DiaDiem`.
- Thêm `DiaDiemThucHien` vào danh sách drop để reset DB dọn sạch bảng cũ.
- `DiaDiem` hiện có:
  - `dia_diem_id`
  - `goi_thau_id`
  - `TenQuanHuyen`
  - `TenTinhThanh`
  - `TenPhuongXa`
- `ThongTinGoiThau` hiện có:
  - `goi_thau_id`
  - `chu_dau_tu_id`
  - `ben_moi_thau_id`
  - `QuyTrinhApDung`
  - `MaGoiThau`
  - `TenGoiThau`
  - `ChiTietNguonVon`
  - `LinhVucDauThau`
  - `HinhThucLCNT`
  - `LoaiHopDong`
  - `GiaDuToanGT`
  - `DonViGiaDuToanGT`
  - `GiaGT`
  - `DonViGiaThau`
  - `GiaGTDD`
  - `DonViGiaGTDD`
  - `TrongNuocHoacNgoaiNuoc`
  - `PhuongThucLCNT`
  - `ThoiGianThucHienGT`
  - `DonViThoiGianThucHienGT`
  - `GTCoNhieuPhanLo`
- `HoSoMoiThau` hiện có:
  - `hsmt_id`
  - `tbmt_id`
  - `Phan2YeuCauKyThuat`
  - `MauDuLieu`
  - `FileTaiLieu`

## Mapping đã khai báo

- `DiaDiem`:
  - `districtName -> TenQuanHuyen`
  - `provName -> TenTinhThanh`
  - `wardName -> TenPhuongXa`
- `ThongTinGoiThau`:
  - `processApply -> QuyTrinhApDung`
  - `bidNo -> MaGoiThau`
  - `bidName -> TenGoiThau`
  - `capitalDetail -> ChiTietNguonVon`
  - `investField -> LinhVucDauThau`
  - `bidForm -> HinhThucLCNT`
  - `contractType/ctype -> LoaiHopDong`
  - `bidEstimatePrice -> GiaDuToanGT`
  - `bidEstimatePriceUnit -> DonViGiaDuToanGT`
  - `bidPrice -> GiaGT`
  - `bidPriceUnit -> DonViGiaThau`
  - `investTotal -> GiaGTDD`
  - `investTotalUnit -> DonViGiaGTDD`
  - `isDomestic -> TrongNuocHoacNgoaiNuoc`
  - `bidMode -> PhuongThucLCNT`
  - `contractPeriod/cperiod -> ThoiGianThucHienGT`
  - `contractPeriodUnit/cperiodUnit -> DonViThoiGianThucHienGT`
  - `isMultiLot/bidoBidStatusDTO.isMultiLot -> GTCoNhieuPhanLo`
- `HoSoMoiThau`:
  - `chapterCode -> Phan2YeuCauKyThuat`
  - `formCode -> MauDuLieu`
  - `formValue -> FileTaiLieu`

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
- Log reset: `src/data/log/db-reset-procurement-schema-2026-06-03T05-50-45-171Z.log`.
- Query metadata xác nhận `DiaDiem`, `ThongTinGoiThau`, `HoSoMoiThau` có đúng danh sách cột mới.
- Query `sys.foreign_keys` xác nhận:
  - `FK_DiaDiem_ThongTinGoiThau`
  - `FK_HoSoMoiThau_ThongBaoMoiThau`
  - `FK_FilePdfYeuCauKyThuat_HoSoMoiThau`
- Query xác nhận bảng cũ `DiaDiemThucHien` không còn trong DB.

## Quyết định kiến trúc

- `DiaDiem` nối về `ThongTinGoiThau` bằng `goi_thau_id`, giữ hướng nối như bảng địa điểm cũ.
- `ThongTinGoiThau` vẫn giữ hai khóa phụ `chu_dau_tu_id`, `ben_moi_thau_id` đã tạo ở task trước.
- Mapping vẫn nằm trong `src/db/procurementFieldMapping.js`, không đưa vào scan/detail module.

## Rủi ro còn lại

- `TrongNuocHoacNgoaiNuoc` đang dùng `BIT` theo source `isDomestic`; nếu cần lưu mô tả chữ thì đổi sang `NVARCHAR`.
- `ThoiGianThucHienGT` đang dùng `INT`; nếu source có dạng chuỗi phức tạp, mapper nghiệp vụ cần normalize hoặc đổi kiểu cột.
- Chưa có importer nghiệp vụ để ghi dữ liệu sạch vào các bảng này.
