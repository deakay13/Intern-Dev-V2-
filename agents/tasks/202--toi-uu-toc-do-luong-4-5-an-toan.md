# Tối ưu tốc độ Luồng 4 và Luồng 5 trong ngưỡng an toàn

## Mục tiêu

- Tăng tốc Luồng 4 Contract PO và Luồng 5/HSMT, đặc biệt Luồng 5.2 tải file kỹ thuật.
- Không nhân thêm nhiều consumer cùng queue vì cơ chế `done` hiện tại chưa an toàn cho nhiều worker cùng loại.
- Tách timeout/retry riêng cho tải file HSMT để file lỗi không giữ slot quá lâu.

## Thay đổi chính

- Cập nhật `.env` sang profile nhanh hơn:
  - `RABBITMQ_PREFETCH_HOSO=4`
  - `RABBITMQ_PREFETCH_HSMT=2`
  - `CONTRACT_PO_LIST_CONCURRENCY=4`
  - `CONTRACT_PO_DETAIL_CONCURRENCY=4`
  - `CONTRACT_PO_LIST_REQUEST_DELAY_MS=150`
  - `CONTRACT_PO_DETAIL_REQUEST_DELAY_MS=150`
  - `CONTRACT_PO_MAX_ATTEMPTS=8`
  - `CONTRACT_PO_COOLDOWN_MS=90000`
  - `CONTRACT_PO_COOLDOWN_EVERY_FAILURES=5`
  - `HSMT_CONCURRENCY_PER_GROUP=4`
  - `HSMT_REQUEST_DELAY_MS=150`
  - `HSMT_MAX_ATTEMPTS=8`
  - `HSMT_COOLDOWN_MS=90000`
  - `HSMT_COOLDOWN_EVERY_FAILURES=5`
  - `HSMT_FILE_DOWNLOAD_CONCURRENCY=4`
  - `HSMT_FILE_DOWNLOAD_DELAY_MS=100`
  - `HSMT_FILE_DOWNLOAD_TIMEOUT_MS=30000`
  - `HSMT_FILE_DOWNLOAD_RETRY_DELAY_MS=5000`
  - `HSMT_FILE_DOWNLOAD_MAX_ATTEMPTS=3`

- `src/config/appConfig.js`
  - Bổ sung cấu hình riêng cho tải file HSMT: timeout, retry delay, max attempts.

- `src/scan/downloadHsmtTechnicalFiles.js`
  - Luồng 5.2 dùng cấu hình riêng `HSMT_FILE_DOWNLOAD_*` thay vì dùng chung `REQUEST_TIMEOUT_MS`, `RETRY_DELAY_MS`, `HSMT_MAX_ATTEMPTS`.

- `src/microservices/pipelineTopology.js`
  - Expose thêm timeout/retry/maxAttempts của HSMT file download vào topology runtime.

- `test/microservicesTopology.test.js`, `test/runtimeOutputPaths.test.js`
  - Cập nhật assert theo profile prefetch/concurrency mới.

- `README.md`, `microservices-pipeline-diagram.html`
  - Đồng bộ tài liệu/sơ đồ với profile tốc độ mới.
  - Cập nhật logic non-gzip: JSON object/array hợp lệ được tự nén gzip, HTML/text/sai shape vẫn retry/fail.

## Lý do không tăng worker container ngay

RabbitMQ hiện gửi một message `done` cho mỗi queue. Nếu chạy nhiều consumer cùng loại trên cùng queue, chỉ một worker nhận `done`; các worker còn lại có thể không thoát hoặc orchestration có thể đợi mãi. Vì vậy thay đổi này tăng tốc trong một worker bằng prefetch/concurrency trước, tránh thay đổi cơ chế điều phối task.

## Xác minh

- Đã chạy test trọng điểm:
  - `node --test test/microservicesTopology.test.js test/downloadHsmtTechnicalFiles.test.js test/gzipSupport.test.js`
  - Kết quả: 14/14 pass.

- Đã chạy full test:
  - `npm test`
  - Kết quả: 112/112 pass.

## Rủi ro còn lại

- Các container Docker đang chạy bằng image cũ sẽ chưa nhận cấu hình/code mới. Cần rebuild/restart run sau khi dừng luồng hiện tại.
- Profile mới nhanh hơn nên vẫn cần quan sát log thực tế; nếu endpoint/proxy bắt đầu timeout nhiều, giảm `CONTRACT_PO_*_CONCURRENCY`, `HSMT_CONCURRENCY_PER_GROUP` hoặc `HSMT_FILE_DOWNLOAD_CONCURRENCY` từng bước.
