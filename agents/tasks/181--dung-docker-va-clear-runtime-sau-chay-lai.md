# Dừng Docker và dọn runtime sau lần chạy lại

## Bối cảnh

Người dùng yêu cầu dừng toàn bộ Docker/pipeline và xoá gzip/json sinh ra trong lần chạy lại.

## Việc đã làm

- Kill các process pipeline liên quan:
  - `runScheduledPipeline.js`
  - `runStreamingDockerPipeline.js`
  - các `docker compose run --rm streaming-*`
- Chạy `docker compose down --remove-orphans`.
- Kiểm tra `docker compose ps`, xác nhận không còn service đang chạy.
- Kiểm tra container còn sót theo tên `msc-pipeline`, không có container còn chạy.
- Xoá runtime artifact trong `src/data/json` với các đuôi:
  - `.gz`
  - `.json`
  - `.ndjson`

## Kết quả dọn file

- Trước khi xoá:
  - `.gz`: 830 file.
  - `.json`: 1 file.
  - `.ndjson`: 204 file.
  - Tổng: 1.035 file.
- Sau khi xoá:
  - Còn lại 0 file `.json/.ndjson/.gz` trong `src/data/json`.

## Ghi chú

- Không xoá log trong `src/data/log` để còn bằng chứng phân tích retry.
- Không xoá Docker image.
- Không drop database trong thao tác này.
- `runtime-token.json` đã bị xoá cùng nhóm `.json`; lần chạy sau cần lấy token lại.
