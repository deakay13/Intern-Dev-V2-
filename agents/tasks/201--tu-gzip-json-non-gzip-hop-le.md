# Tự gzip response JSON non-gzip hợp lệ

## Yêu cầu

Khi endpoint không trả `content-encoding=gzip`, hệ thống không được tự gzip mọi response một cách mù quáng. Nếu body là JSON hợp lệ thì tự nén lại thành gzip để tiếp tục lưu trữ; nếu là HTML/error/không parse được JSON thì vẫn retry/fail như trước.

## Thay đổi

- Cập nhật `src/scan/gzipSupport.js`:
  - Thêm `normalizeNonGzipJsonResponse`.
  - `assertGzipResponse` giờ sẽ tự chuẩn hóa response non-gzip nếu body parse được JSON object/array.
  - `requestGzipToFile` có nhánh ghi `.gz` từ body JSON non-gzip hợp lệ.
  - HTML hoặc body không phải JSON object/array vẫn ném lỗi `ENON_GZIP_RESPONSE` và giữ `responsePreview` để retry/log.
  - Response được chuẩn hóa có metadata:
    - `normalizedFromNonGzipJson: true`
    - `originalContentEncoding`
    - header nội bộ `x-original-content-encoding`.
- Cập nhật `test/gzipSupport.test.js`:
  - Test tự gzip non-gzip JSON buffer.
  - Test không gzip HTML/error page.
  - Test `requestGzipToFile` ghi file gzip khi server trả JSON không gzip.

## File thay đổi

- `src/scan/gzipSupport.js`
- `test/gzipSupport.test.js`

## Kiểm chứng

- `node --test test/gzipSupport.test.js`: pass `7/7`.
- `npm test`: pass `112/112`.

## Lưu ý vận hành

- Thay đổi này chỉ áp dụng cho process/container chạy code mới.
- Các container Docker đang chạy vẫn dùng image cũ; cần build lại image và chạy lại service thì logic này mới có hiệu lực trong pipeline Docker.
- Logic chỉ tự gzip JSON hợp lệ, không che giấu các response HTML/chặn/lỗi.

## Rủi ro còn lại

- Module chung chỉ xác thực body là JSON object/array; shape nghiệp vụ chi tiết vẫn do caller kiểm tra sau khi đọc gzip.
- Nếu endpoint trả JSON lỗi nhưng vẫn là object, caller có thể cần validate shape để phát hiện dữ liệu không đúng.
