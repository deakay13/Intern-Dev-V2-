# Báo cáo tác vụ: Cập nhật bảng hợp đồng và chi tiết hợp đồng
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

Cập nhật bảng `ThongTinChuYeuHopDong` theo cột mapping mới và thêm bảng `ThongTinChiTietHopDong` nối với bảng hợp đồng chủ yếu.

## Nội dung đã thực hiện

- Xóa các cột nghiệp vụ cũ của `ThongTinChuYeuHopDong` trong schema code:
  - `loai_hop_dong`
  - `thoi_gian_thuc_hien_goi_thau`
  - `chi_tiet_cam_ket_thoi_gian`
- Giữ lại khóa chính `hop_dong_id` và khóa ngoại `goi_thau_id`.
- Thêm các cột mới cho `ThongTinChuYeuHopDong`:
  - `SoHieuHopDong`
  - `NgayKiHopDong`
  - `TrangThaihopDong`
- Thêm bảng mới `ThongTinChiTietHopDong` với khóa chính `ct_hop_dong_id` và khóa ngoại `hop_dong_id`.
- Thêm foreign key `FK_ThongTinChiTietHopDong_ThongTinChuYeuHopDong`.
- Bổ sung migration idempotent trong SQL setup cho `ThongTinChuYeuHopDong`: nếu bảng đã tồn tại thì thêm cột mới và drop 3 cột cũ.
- Cập nhật mapping:
  - `contractCode` -> `SoHieuHopDong`
  - `contractSignDate` -> `NgayKiHopDong`
  - `status` -> `TrangThaihopDong`
  - `contractName` -> `TenHopDong`
  - `contractType` -> `LoaiHopDong`
  - `timeBidding` -> `ThoiGianThucHienGoiThau`
  - `contractPeriodText` -> `ThoiGianThucHienHopDong`
  - `contractEffectiveDate` -> `NgayHopDongHieuLuc`
  - `priceBefore` -> `GiaTruocThue_VNĐ`
  - `vatPrice` -> `Thue_VNĐ`
  - `priceAfter` -> `GiaSauThue_VNĐ`
- Cập nhật preview mapper để sinh dữ liệu cho cả 2 bảng hợp đồng.
- Cập nhật importer để import bảng cha trước bảng con và normalize đúng kiểu ngày/số tiền.
- Cập nhật README và tài liệu kiểm tra field để không còn ghi bảng hợp đồng là chưa mapping.

## File thay đổi

- `src/db/procurementSchema.js`
- `src/db/procurementFieldMapping.js`
- `src/db/procurementPreviewMapper.js`
- `src/db/importProcurementPreviewGroup.js`
- `test/procurementSchema.test.js`
- `test/procurementFieldMapping.test.js`
- `test/procurementPreviewMapper.test.js`
- `test/importProcurementPreviewGroup.test.js`
- `README.md`
- `KIEM_TRA_FIELD_NULL_KHONG_CO_SMART_SEARCH.md`

## Kiểm tra

- Đã chạy kiểm tra cú pháp:
  - `node --check src/db/procurementSchema.js`
  - `node --check src/db/procurementFieldMapping.js`
  - `node --check src/db/procurementPreviewMapper.js`
  - `node --check src/db/importProcurementPreviewGroup.js`
- Đã chạy `npm test`.
- Kết quả: 30/30 test pass.

## Quyết định kiến trúc

- Chọn giữ `ThongTinChuYeuHopDong` là bảng cha nối với `ThongTinGoiThau` qua `goi_thau_id`.
- Chọn thêm `ThongTinChiTietHopDong` là bảng con nối với `ThongTinChuYeuHopDong` qua `hop_dong_id`.
- Mapping vẫn nằm ở tầng `src/db`, không đưa SQL concern vào module scan/detail.

## Rủi ro còn lại

- Với `ThongTinChuYeuHopDong`, `npm run db:setup` hiện đã có migration nhẹ để thêm cột mới và drop 3 cột cũ. Các thay đổi lớn hơn như đổi khóa kỹ thuật của một bảng đã tồn tại vẫn nên dùng drop/recreate hoặc migration riêng.
- Nếu database đã có một phiên bản rất cũ của `ThongTinChiTietHopDong` với khóa kỹ thuật khác, cần drop/tạo lại DB hoặc viết migration riêng vì bảng này hiện được khai báo là bảng mới theo schema chuẩn.
- Các file runtime mapped JSON cũ trong `src/data/json/**` vẫn có shape cũ cho tới khi chạy lại `npm run db:preview:procurement -- all`.
