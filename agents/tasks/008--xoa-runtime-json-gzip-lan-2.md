# Xoá runtime JSON và GZIP lần 2

## Mục tiêu

- Xoá toàn bộ file `.json` và `.gz` trong `src/data` để chạy lại thử từ đầu sau khi cấu hình tải detail tốc độ cao phát sinh lỗi sớm.
- Giữ lại các file `.log` để còn kiểm tra lỗi và so sánh benchmark.

## Thao tác đã thực hiện

- Kiểm tra thư mục gốc trước khi xoá:
  - `D:\Intern-Dev(V2)\src\data`.
- Đếm file trước khi xoá:
  - Tổng file `.json` và `.gz`: `277`.
  - File `.json`: `5`.
  - File `.gz`: `272`.
- Xoá các file có đuôi:
  - `.json`.
  - `.gz`.
- Không xoá file `.log`.

## Kiểm tra sau khi xoá

- Đã kiểm tra lại trong `src/data`.
- Số file `.json` và `.gz` còn lại: `0`.

## Rủi ro còn lại

- Runtime token, bulk gzip, filtered JSON và detail gzip đã bị xoá, nên cần chạy lại theo thứ tự:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
  - `pnpm run scan:gzip:details`.
- Log cũ vẫn được giữ lại để phân tích lỗi `Unexpected token '<'` và `ECONNRESET`.

## Verification

- Đã kiểm tra count trước và sau xoá bằng PowerShell.
- Không chạy `npm test` vì chỉ xoá runtime artifact, không thay đổi code.
