# Cập nhật 4 bảng nghiệp vụ và mapping nguồn dữ liệu

## Mục tiêu

- Chỉ chỉnh các bảng theo dữ liệu người dùng gửi:
  - `ThongTinCoBan`
  - `ThongTinChungKHLCNT`
  - `ThongTinDuThau`
  - `ThongTinQuyetDinhPheDuyet`
- Xóa cột nghiệp vụ cũ trong các bảng này, giữ lại khóa chính và khóa phụ nối bảng.
- Khai báo mapping source field sang cột DB cho 4 bảng.

## Thay đổi schema

- Đổi bảng `ThongTinChungCuaKhlcnt` thành `ThongTinChungKHLCNT`.
- Giữ bảng cũ `ThongTinChungCuaKhlcnt` trong danh sách drop để reset DB dọn sạch được bảng đã tạo trước đó.
- `ThongTinCoBan` hiện có:
  - `ttcb_id`
  - `tt_chung_id`
  - `maTBMT`
  - `ngayDangTaiThau`
- `ThongTinChungKHLCNT` hiện có:
  - `tt_khlcnt_id`
  - `tt_chung_id`
  - `maKLCNT`
  - `tenKHLCNT`
  - `tenDuAn`
  - `loaiKeHoach`
- `ThongTinDuThau` hiện có:
  - `ttdt_id`
  - `tt_chung_id`
  - `thoiDiemDongThau`
  - `thoiDiemMoThau`
  - `hieuLucHSMT`
  - `DonViHieuLucHSMT`
  - `soTienBaoDam`
  - `HinhThucBaoDam`
  - `HinhThucDT`
- `ThongTinQuyetDinhPheDuyet` hiện có:
  - `qdpd_id`
  - `tt_chung_id`
  - `soQuyetDinhPD`
  - `TrangThaiPD`
  - `NgayPD`
  - `coQuanBanHanhQD`
  - `MaFile`
  - `TenFile`

## Mapping đã khai báo

- Thêm `src/db/procurementFieldMapping.js`.
- Mapping:
  - `notifyNo -> ThongTinCoBan.maTBMT`
  - `originalPublicDate -> ThongTinCoBan.ngayDangTaiThau`
  - `planNo -> ThongTinChungKHLCNT.maKLCNT`
  - `planName -> ThongTinChungKHLCNT.tenKHLCNT`
  - `projectName/pName -> ThongTinChungKHLCNT.tenDuAn`
  - `planType -> ThongTinChungKHLCNT.loaiKeHoach`
  - `bidCloseDate -> ThongTinDuThau.thoiDiemDongThau`
  - `bidOpenDate -> ThongTinDuThau.thoiDiemMoThau`
  - `bidValidityPeriod -> ThongTinDuThau.hieuLucHSMT`
  - `bidValidityPeriodUnit -> ThongTinDuThau.DonViHieuLucHSMT`
  - `guaranteeValue/bidGuaranteeValue -> ThongTinDuThau.soTienBaoDam`
  - `guaranteeForm/bidGuaranteeForm -> ThongTinDuThau.HinhThucBaoDam`
  - `isInternet -> ThongTinDuThau.HinhThucDT`
  - `decisionNo -> ThongTinQuyetDinhPheDuyet.soQuyetDinhPD`
  - `approvalStatus -> ThongTinQuyetDinhPheDuyet.TrangThaiPD`
  - `decisionDate -> ThongTinQuyetDinhPheDuyet.NgayPD`
  - `decisionAgency -> ThongTinQuyetDinhPheDuyet.coQuanBanHanhQD`
  - `decisionFileId -> ThongTinQuyetDinhPheDuyet.MaFile`
  - `decisionFileName -> ThongTinQuyetDinhPheDuyet.TenFile`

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
- Log reset: `src/data/log/db-reset-procurement-schema-2026-06-03T03-58-52-044Z.log`.
- Kết quả query metadata xác nhận 4 bảng có đúng danh sách cột mới.
- Kết quả query foreign key xác nhận 4 bảng vẫn nối về `ThongTinChung.tt_chung_id`.

## Quyết định kiến trúc

- Mapping được đặt ở `src/db/procurementFieldMapping.js`, thuộc DB layer.
- Scan/detail module vẫn chỉ chịu trách nhiệm lấy raw data, không trộn logic cột nghiệp vụ vào scraper.
- Chưa viết importer nghiệp vụ vào 4 bảng này vì yêu cầu hiện tại là chỉnh schema và khai báo mapping.

## Rủi ro còn lại

- `HinhThucDT` đang dùng kiểu `BIT` theo nguồn `isInternet`. Nếu sau này cần lưu text như `Qua mạng` hoặc `Không qua mạng`, cần đổi sang `NVARCHAR`.
- Chưa có mapper thực thi insert/update vào các bảng nghiệp vụ; bước đó cần thiết kế sau khi chốt đầy đủ tất cả bảng.
- Reset schema đã xóa dữ liệu trong nhóm bảng nghiệp vụ, còn bảng raw/import được giữ lại.
