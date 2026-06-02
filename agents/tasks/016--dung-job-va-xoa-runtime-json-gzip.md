# Dừng job và xoá runtime JSON/GZIP

## Mục tiêu

- Dừng job detail còn chạy sau khi phiên lệnh trước bị ngắt.
- Xoá toàn bộ file runtime `.json` và `.gz` trong `src/data`.
- Giữ lại log để tiếp tục phân tích lỗi và cấu hình.

## Thao tác đã thực hiện

- Kiểm tra process còn chạy liên quan tới detail/scan:
  - Có process `pnpm run scan:gzip:details`.
  - Có process `node src/scan/fetchDetailGzip.js`.
- Đã dừng các process detail còn chạy trước khi xoá file.
- Kiểm tra thư mục gốc trước khi xoá:
  - `D:\Intern-Dev(V2)\src\data`.
- Đếm file trước khi xoá:
  - Tổng file `.json` và `.gz`: `284`.
  - File `.json`: `5`.
  - File `.gz`: `279`.
- Xoá các file có đuôi:
  - `.json`.
  - `.gz`.
- Không xoá file `.log`.

## Kiểm tra sau khi xoá

- Đã kiểm tra lại trong `src/data`.
- Số file `.json` và `.gz` còn lại: `0`.

## Rủi ro còn lại

- Dữ liệu runtime đã xoá sạch nên cần chạy lại từ đầu:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
  - `pnpm run scan:gzip:details`.
- Log cũ vẫn còn để kiểm tra việc endpoint bị chặn ở luồng detail.

## Verification

- Đã kiểm tra process trước và sau khi dừng.
- Đã kiểm tra count file trước và sau khi xoá.
- Không chạy `npm test` vì chỉ dừng runtime job và xoá artifact, không thay đổi code.
