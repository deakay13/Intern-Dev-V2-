# Xoá runtime JSON và GZIP lần 3

## Mục tiêu

- Xoá toàn bộ file `.json` và `.gz` trong `src/data` để chạy lại với cấu hình detail đã giảm xuống khoảng 80% mức tối đa.
- Giữ lại file `.log` để tiếp tục so sánh lỗi và tốc độ giữa các lần thử.

## Thao tác đã thực hiện

- Kiểm tra thư mục gốc trước khi xoá:
  - `D:\Intern-Dev(V2)\src\data`.
- Đếm file trước khi xoá:
  - Tổng file `.json` và `.gz`: `270`.
  - File `.json`: `5`.
  - File `.gz`: `265`.
- Xoá các file có đuôi:
  - `.json`.
  - `.gz`.
- Không xoá file `.log`.

## Kiểm tra sau khi xoá

- Đã kiểm tra lại trong `src/data`.
- Số file `.json` và `.gz` còn lại: `0`.

## Rủi ro còn lại

- Dữ liệu runtime đã xoá sạch, nên cần chạy lại đủ thứ tự:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
  - `pnpm run scan:gzip:details`.
- Nếu detail vẫn bị chặn ở cấu hình `DETAIL_CONCURRENCY_PER_GROUP=8`, cần tiếp tục giảm concurrency hoặc thêm delay nhỏ.

## Verification

- Đã kiểm tra count trước và sau xoá bằng PowerShell.
- Không chạy `npm test` vì chỉ xoá runtime artifact, không thay đổi code.
