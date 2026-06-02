# Xoá runtime JSON và GZIP lần 4

## Mục tiêu

- Xoá toàn bộ dữ liệu runtime `.json` và `.gz` trong `src/data` để chạy lại sạch.
- Giữ lại file `.log` phục vụ so sánh lỗi và tốc độ.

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

- Dữ liệu runtime đã xoá sạch, cần chạy lại đủ thứ tự:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
  - `pnpm run scan:gzip:details`.

## Verification

- Đã kiểm tra count trước và sau xoá bằng PowerShell.
- Không chạy `npm test` vì chỉ xoá runtime artifact, không thay đổi code.
