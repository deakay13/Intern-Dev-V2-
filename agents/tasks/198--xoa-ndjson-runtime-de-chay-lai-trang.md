# Xóa NDJSON runtime để chạy lại trắng

## Mục tiêu

Xóa tiếp các file `*.ndjson` trong `src/data` để người dùng chạy lại pipeline từ đầu mà không dùng dữ liệu incremental cũ.

## Phạm vi thao tác

- Chỉ thao tác trong `src/data`.
- Xóa file:
  - `*.ndjson`
- Trước đó các file `*.gz` và `*.json` đã được xóa ở task `197`.
- Giữ lại:
  - File binary tải về như PDF/DOCX/RAR/ZIP/XLSX.
  - Log `.log`.

## Kết quả

- Đã xóa `14` file `*.ndjson`.
- Tổng dung lượng đã xóa khoảng `3,063,123,082` bytes.
- Kiểm tra sau xóa:
  - File `*.gz`/`*.json`/`*.ndjson` còn lại trong `src/data`: `0`.
  - File binary HSMT download còn lại: `3,835`.

## File còn lại trong `src/data`

- `.pdf`: `2,531`
- `.docx`: `984`
- `.doc`: `181`
- `.rar`: `109`
- `.zip`: `18`
- `.xlsx`: `12`
- `.log`: `53`

## Rủi ro còn lại

- Vì file PDF/DOCX/RAR/ZIP/XLSX vẫn còn, Luồng 5.2 có thể skip tải lại file nếu `HSMT_FILE_DOWNLOAD_FORCE_REFRESH=false` và file đã tồn tại size > 0.
- Nếu muốn chạy trắng cả file tải về, cần xóa thêm `src/data/json/05-hsmt/files/download`.
