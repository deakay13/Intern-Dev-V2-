# Hiển thị Không có và rỗng trong procurement-mapped
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Giữ đầy đủ các cột trong `src/data/json/procurement-mapped/ttc-vk-adb.json`.
- Không hiển thị `null` trong phần dữ liệu `tables`.
- Phân biệt field không tồn tại trong response và field có tồn tại nhưng API trả null.

## Quy ước mới

- `""`: response gốc có field nhưng giá trị null hoặc rỗng.
- `"Không có"`: response gốc không có field đó.
- Khi insert vào SQL Server, cả hai giá trị hiển thị trên đều được chuẩn hóa thành SQL `NULL`.

## Thay đổi

- Cập nhật `src/db/procurementPreviewMapper.js`:
  - Mapper kiểm tra field nguồn có tồn tại hay không.
  - Nếu field có tồn tại nhưng null/rỗng thì ghi `""`.
  - Nếu field không tồn tại thì ghi `"Không có"`.
  - Giữ đủ cột để dễ đối chiếu mapping với các nhóm khác.
- Cập nhật `src/db/importProcurementPreviewGroup.js`:
  - `normalizeSqlValue` chuyển `""` và `"Không có"` thành SQL `NULL`.
- Cập nhật test:
  - `test/procurementPreviewMapper.test.js`.
  - `test/importProcurementPreviewGroup.test.js`.
- Cập nhật `README.md` với quy ước giá trị trong file mapped.

## Kiểm tra

- Đã chạy `npm test`: 23 test pass.
- Đã chạy `node --check src/db/procurementPreviewMapper.js`.
- Đã chạy `node --check src/db/importProcurementPreviewGroup.js`.
- Đã chạy `npm run db:preview:procurement`.
- Kiểm tra `tables` trong `ttc-vk-adb.json`:
  - `nullCountInTables`: 0.
  - `blankCountInTables`: 30.
  - `missingLabelCountInTables`: 88.

## Ghi chú

- Thay đổi này chỉ ảnh hưởng file preview/mapped và import preview.
- Không thay đổi dữ liệu gzip, extracted JSON hoặc response gốc.
