# Dọn runtime JSON và gzip sau lần retry

## Bối cảnh

Người dùng yêu cầu xoá các file JSON/gzip sinh ra từ lần chạy thử trước đó.

## Phạm vi dọn

- Chỉ dọn trong thư mục `src/data/json`.
- Chỉ xoá các file có đuôi:
  - `.json`
  - `.ndjson`
  - `.gz`
- Không xoá log trong `src/data/log`.
- Không đụng code, cấu hình, Docker image hoặc database.

## Kết quả

- Trước khi xoá:
  - `.gz`: 2.105 file.
  - `.ndjson`: 204 file.
  - `.json`: 1 file.
  - Tổng: 2.310 file.
- Sau khi xoá:
  - Còn lại 0 file `.json/.ndjson/.gz` trong `src/data/json`.

## Rủi ro còn lại

- Token runtime trong `src/data/json/01-auth/runtime-token.json` cũng đã bị xoá vì thuộc nhóm `.json`. Lần chạy kế tiếp cần chạy lại Luồng 1 hoặc dùng `npm run pipeline:full` để lấy token mới.
