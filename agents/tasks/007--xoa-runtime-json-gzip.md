# Xoá runtime JSON và GZIP trong data

## Mục tiêu

- Xoá toàn bộ file `.json` và `.gz` trong `src/data` để bắt đầu lại luồng dữ liệu từ đầu.
- Giữ lại các file log để còn đối chiếu lịch sử chạy và benchmark.

## Thao tác đã thực hiện

- Kiểm tra thư mục gốc trước khi xoá:
  - `D:\Intern-Dev(V2)\src\data`.
- Đếm file trước khi xoá:
  - Tổng file `.json` và `.gz`: `10205`.
  - File `.json`: `5`.
  - File `.gz`: `10200`.
- Xoá các file có đuôi:
  - `.json`.
  - `.gz`.
- Không xoá file `.log`.

## Kiểm tra sau khi xoá

- Đã kiểm tra lại trong `src/data`.
- Số file `.json` và `.gz` còn lại: `0`.

## Rủi ro còn lại

- Dữ liệu runtime đã bị xoá đúng theo yêu cầu, nên các luồng sau cần chạy lại từ đầu:
  - Lấy token.
  - Scan bulk gzip.
  - Fetch detail gzip.
- Log cũ vẫn còn để so sánh tốc độ và lỗi mạng.

## Verification

- Đã kiểm tra count trước và sau xoá bằng PowerShell.
- Không chạy `npm test` vì chỉ xoá runtime artifact, không thay đổi code.
