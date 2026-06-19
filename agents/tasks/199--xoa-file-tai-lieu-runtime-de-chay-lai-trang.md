# Xóa file tài liệu runtime để chạy lại trắng

## Mục tiêu

Xóa các file tài liệu đã tải về trong `src/data` để chạy lại pipeline trắng hoàn toàn, bao gồm cả bước tải file HSMT.

## Phạm vi thao tác

- Chỉ thao tác trong `src/data`.
- Xóa các đuôi:
  - `.pdf`
  - `.docx`
  - `.doc`
  - `.rar`
  - `.zip`
  - `.xlsx`

## Kết quả

- Đã xóa `3,835` file tài liệu.
- Tổng dung lượng đã xóa khoảng `7,837,603,195` bytes.
- Chi tiết:
  - `.pdf`: `2,531`
  - `.docx`: `984`
  - `.doc`: `181`
  - `.rar`: `109`
  - `.zip`: `18`
  - `.xlsx`: `12`

## Kiểm tra sau xóa

- File `*.gz`, `*.json`, `*.ndjson`, `.pdf`, `.docx`, `.doc`, `.rar`, `.zip`, `.xlsx` còn lại trong `src/data`: `0`.
- File còn lại trong `src/data`: `53` file `.log`.
- Một số thư mục runtime rỗng vẫn được giữ để pipeline có thể ghi lại khi chạy.

## Rủi ro còn lại

- Chỉ còn log cũ; nếu muốn thư mục runtime sạch tuyệt đối, có thể dọn thêm `src/data/log/*.log` hoặc chạy cron cleanup log.
