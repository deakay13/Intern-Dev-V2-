# Gom raw smart-search hiện có thành một NDJSON

## Mục tiêu

Dọn dữ liệu raw smart-search hiện có theo cấu trúc mới để thư mục `src/data/json/02-smart-search/raw` không còn nhiều file `page-xxxx.ndjson`, thay bằng một file tổng hợp duy nhất.

## Thay đổi chính

- Thêm runtime script `src/runtime/consolidateSmartSearchRaw.js`.
- Thêm script npm:
  - `data:consolidate:smart-search-raw`.
  - `data:consolidate:smart-search-raw:dry-run`.
- Script đọc các file legacy `page-xxxx.ndjson`, chuyển mỗi page sang format mới:
  - `pageNumber`.
  - `response`.
- Script ghi ra `src/data/json/02-smart-search/raw/smart-search-pages.raw.ndjson`.
- Sau khi ghi thành công, script xóa các file legacy `page-xxxx.ndjson`.
- Cập nhật `README.md` để ghi lại lệnh migrate raw cũ.
- Thêm test `test/consolidateSmartSearchRaw.test.js`.

## Dữ liệu runtime đã dọn

- Đã chạy dry-run:
  - Tìm thấy `200` file legacy.
  - Dự kiến ghi `200` dòng output.
- Đã chạy migrate thật:
  - Ghi `smart-search-pages.raw.ndjson`.
  - Xóa `200` file `page-xxxx.ndjson`.
- Kiểm tra sau migrate:
  - `smart-search-pages.raw.ndjson` có `200` dòng.
  - Còn `0` file `page-*.ndjson` trong thư mục raw smart-search.

## File đã thay đổi

- `README.md`
- `package.json`
- `src/runtime/consolidateSmartSearchRaw.js`
- `test/consolidateSmartSearchRaw.test.js`

## Đã kiểm tra

- `npm test -- test/consolidateSmartSearchRaw.test.js test/gzipCleanup.test.js`: pass 4/4.
- `npm run data:consolidate:smart-search-raw:dry-run`: pass, phát hiện đúng 200 file legacy.
- `npm run data:consolidate:smart-search-raw`: pass, gom và xóa file legacy.
- `npm test`: pass 105/105.

## Rủi ro còn lại

- Script này có xóa file legacy khi chạy thật. Nếu chỉ muốn xem trước, cần chạy `npm run data:consolidate:smart-search-raw:dry-run`.
- Dữ liệu runtime trong `src/data/**` là artifact local và có thể bị ignore bởi git, nên bằng chứng chính nằm ở kết quả lệnh kiểm tra và báo cáo này.
