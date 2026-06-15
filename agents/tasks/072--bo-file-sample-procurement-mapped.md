# Bỏ file sample trong procurement-mapped
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Chỉ giữ file JSON chứa dữ liệu sẽ insert thử vào DB.
- Bỏ file `.sample.json` vì người dùng chỉ cần xem đúng dữ liệu insert.

## Thay đổi

- Cập nhật `src/db/exportProcurementMappedPreview.js`:
  - Không còn sinh `ttc-vk-adb.sample.json`.
  - Manifest không còn trường `sampleFile`.
- Cập nhật `README.md`:
  - Bỏ nhắc tới file sample.
  - Ghi rõ output preview chỉ gồm `ttc-vk-adb.json` và `manifest.json`.
- Xóa runtime artifact `src/data/json/procurement-mapped/ttc-vk-adb.sample.json`.

## Kiểm tra

- Đã chạy `npm test`: 22 test pass.
- Đã chạy `node --check src/db/exportProcurementMappedPreview.js`.
- Đã chạy `npm run db:preview:procurement`.
- Folder `src/data/json/procurement-mapped` hiện chỉ còn:
  - `manifest.json`.
  - `ttc-vk-adb.json`.

## Ghi chú

- `ttc-vk-adb.json` trong `procurement-mapped` là file dữ liệu đã map theo bảng DB và là file dùng cho insert thử.
- `manifest.json` chỉ là file thống kê số dòng, không dùng để insert.
