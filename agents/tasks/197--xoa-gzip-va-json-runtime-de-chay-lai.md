# Xóa gzip và JSON runtime để chạy lại

## Mục tiêu

Xóa các file runtime `*.gz` và `*.json` trong `src/data` theo yêu cầu để người dùng tự chạy lại pipeline từ đầu.

## Phạm vi thao tác

- Chỉ thao tác trong `src/data`.
- Xóa file:
  - `*.gz`
  - `*.json`
- Giữ lại:
  - `*.ndjson`
  - file binary tải về như PDF/DOCX/RAR/ZIP trong `05-hsmt/files/download`.
  - log không có đuôi `.json`.

## Kết quả

- Đã xóa `43,527` file `*.gz`/`*.json`.
- Tổng dung lượng đã xóa khoảng `245,684,608` bytes.
- Kiểm tra sau xóa:
  - File `*.gz`/`*.json` còn lại trong `src/data`: `0`.
  - File `*.ndjson` còn lại: `14`.
  - File binary HSMT download còn lại: `3,835`.

## Đã kiểm tra

- Kiểm tra target nằm trong workspace trước khi xóa.
- Kiểm tra lại số lượng file sau cleanup.

## Rủi ro còn lại

- Vì vẫn giữ `*.ndjson`, nếu chạy pipeline với chế độ incremental thì một số bước có thể dựa vào NDJSON cũ để skip record cũ. Nếu muốn chạy trắng hoàn toàn, cần xóa thêm NDJSON và file download theo yêu cầu riêng.
