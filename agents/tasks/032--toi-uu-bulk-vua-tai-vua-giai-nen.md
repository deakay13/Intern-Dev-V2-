# Báo cáo task 032 - Tối ưu bulk smart-search vừa tải vừa giải nén

## Mục tiêu

- Kết hợp tải gzip và giải nén ngay trong luồng `npm run scan:gzip:bulk`.
- Tránh việc page vừa tải xong lại đọc file `.gz` từ disk và giải nén thêm lần nữa khi merge `filtered.json`.

## Thay đổi đã thực hiện

- Cập nhật `src/scan/fetchBulkGzip.js`:
  - `fetchGzipPageOnce` sau khi nhận response sẽ:
    - Giải nén/parse JSON ngay từ response.
    - Validate shape `json.page.content`.
    - Lưu raw gzip xuống `src/data/json/gzip/*.gz`.
    - Trả về luôn `records` đã lọc field để bước merge dùng ngay.
  - `fetchGzipPageWithResume` khi skip page đã có sẵn vẫn đọc gzip hiện có và trả về `records`.
  - `fetchPendingPages` gom `pageRecords` theo page để bước merge dùng lại dữ liệu đã giải nén.
  - Early-exit kiểm tra record trùng ưu tiên dùng `records` đã có trong RAM, chỉ fallback đọc gzip từ disk khi cần.
  - Bước merge dùng `pageRecords` trước, chỉ đọc lại `.gz` với page không có dữ liệu giải nén trong lần chạy hiện tại.

- Cập nhật `README.md`:
  - Ghi rõ bulk smart-search vừa lưu raw gzip vừa dùng JSON đã giải nén để merge.

## Luồng bulk sau thay đổi

- Gọi endpoint smart-search.
- Nhận response gzip.
- Giải nén response để lấy JSON page.
- Lưu raw gzip xuống `src/data/json/gzip/page-xxxx.gz`.
- Dùng ngay records đã giải nén để merge `filtered.json`.
- Tách `filtered.json` thành 3 file input detail trong `src/data/json/by-bidform/`.

## Kiểm chứng

- Đã chạy:

```powershell
node --check src/scan/fetchBulkGzip.js
npm test
```

- Kết quả:
  - 7 test pass.
  - 0 test fail.

## Rủi ro còn lại

- Với page đã có sẵn từ lần chạy trước, hệ thống vẫn phải đọc gzip từ disk để lấy records. Đây là đúng kỳ vọng vì không có response mới trong RAM.
- Chưa chạy live endpoint sau thay đổi này trong task này; kiểm chứng hiện tại là syntax và unit test.
