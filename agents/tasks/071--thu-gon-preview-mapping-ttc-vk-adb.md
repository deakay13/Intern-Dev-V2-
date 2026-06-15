# Thu gọn preview mapping cho ttc-vk-adb
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Chỉ map và xem trước nhóm `ttc-vk-adb` trong `src/data/json/procurement-mapped`.
- Giữ khả năng map nhóm khác hoặc cả 3 nhóm khi cần, nhưng không tạo dư mặc định.

## Thay đổi

- Cập nhật `src/db/exportProcurementMappedPreview.js`:
  - Mặc định `npm run db:preview:procurement` chỉ map `ttc-vk-adb`.
  - Có thể chạy `npm run db:preview:procurement -- detail` để map một nhóm khác.
  - Có thể chạy `npm run db:preview:procurement -- all` để map cả 3 nhóm.
- Cập nhật `test/procurementPreviewMapper.test.js` để kiểm tra chọn group.
- Cập nhật `README.md` để tài liệu không còn mặc định hướng người dùng xem 3 file.
- Dọn runtime artifact cũ trong `src/data/json/procurement-mapped`, chỉ giữ:
  - `manifest.json`.
  - `ttc-vk-adb.json`.
  - `ttc-vk-adb.sample.json`.

## Kiểm tra

- Đã chạy `npm test`: 22 test pass.
- Đã chạy `node --check src/db/exportProcurementMappedPreview.js`.
- Đã chạy `npm run db:preview:procurement`.
- Manifest mới chỉ chứa group `ttc-vk-adb`.

## Ghi chú

- Các file `detail.json`, `detail.sample.json`, `ttc-ldt.json`, `ttc-ldt.sample.json` trong `procurement-mapped` chỉ là artifact preview cũ, không phải file giải nén gốc.
- File giải nén gốc vẫn nằm ở `src/data/json/detail/extracted/`.
