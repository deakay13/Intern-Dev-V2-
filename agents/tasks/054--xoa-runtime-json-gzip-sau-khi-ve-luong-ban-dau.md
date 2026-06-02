# Báo cáo tác vụ: xoá runtime JSON và gzip

## Mục tiêu

- Xoá dữ liệu runtime `.json` và `.gz` để chuẩn bị chạy lại luồng từ đầu.

## Thực hiện

- Đã xoá các file `*.json` và `*.gz` trong `src/data/json`.
- Không xoá source code.
- Không xoá log trong `src/data/log`.
- Không đụng database.

## Kiểm chứng

- Đã kiểm tra lại `src/data/json`: không còn file `.json` hoặc `.gz`.
