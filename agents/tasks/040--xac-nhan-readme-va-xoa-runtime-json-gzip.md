# Báo cáo task 040 - Xác nhận README và xóa runtime JSON/GZIP

## Mục tiêu

- Xác nhận README đang mô tả đúng cấu trúc tải gzip trước, giải nén riêng sau.
- Xóa toàn bộ file runtime `*.json` và `*.gz` trong `src/data/json` để chạy lại từ đầu.

## Thay đổi đã thực hiện

- Đã kiểm tra `README.md`:
  - Luồng chính gồm 4 bước:
    - `npm run auth:token`
    - `npm run scan:gzip:bulk`
    - `npm run scan:gzip:details`
    - `npm run scan:gzip:extract`
  - `scan:gzip:details` chỉ tải/lưu raw detail gzip.
  - `scan:gzip:extract` giải nén detail gzip sau khi tải xong.

- Đã xóa toàn bộ file `*.json` và `*.gz` dưới:

```text
src/data/json
```

## Kiểm chứng

- Đã kiểm tra lại `src/data/json` không còn file runtime.
- Đã chạy:

```powershell
npm test
```

- Kết quả:
  - 7 test pass.
  - 0 test fail.

## Lệnh chạy lại

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run scan:gzip:extract
```
