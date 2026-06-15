# Báo cáo task 172 - Bổ sung bảng log và CronJob dọn log

## Mục tiêu

- Bổ sung các bảng log để có nơi lưu kết quả job và audit dọn log.
- Tạo CronJob dọn log định kỳ để tránh file log và bảng log phình dữ liệu.
- Cập nhật `microservices-pipeline-diagram.html` và README để mô tả cấu trúc mới.

## Thay đổi chính

- Thêm cấu hình log retention trong `src/config/appConfig.js`:
  - `LOG_RETENTION_DAYS`
  - `LOG_DB_ENABLED`
  - `LOG_CLEANUP_SCHEDULER_ENABLED`
  - `LOG_CLEANUP_CRON`
  - `LOG_CLEANUP_TIMEZONE`
  - `LOG_CLEANUP_DRY_RUN`
  - `LOG_CLEANUP_DB_ENABLED`
- Bổ sung 3 bảng log trong `src/db/procurementSchema.js`:
  - `PipelineRunLog`: lưu dòng kết quả tổng hợp của job.
  - `PipelineStepLog`: lưu event/step chi tiết, FK về `PipelineRunLog`.
  - `PipelineLogCleanup`: lưu audit các lần dọn log.
- Thêm DB log writer best-effort:
  - `src/logging/dbLogWriter.js`
  - `writeJobResult` vẫn ghi file log như cũ; nếu `LOG_DB_ENABLED=true` thì ghi thêm vào DB, nếu DB lỗi thì chỉ ghi WARN và không làm fail job.
- Thêm cơ chế dọn log:
  - `src/logging/logRetention.js`
  - `src/logging/cleanupLogs.js`
  - `src/logging/logCleanupScheduler.js`
- Thêm scripts:
  - `npm run log:cleanup`
  - `npm run log:cleanup:dry-run`
  - `npm run log:cleanup:scheduler`
  - `npm run log:cleanup:run-now`
- Cập nhật `.env`, `.env.example`, `README.md`, `microservices-pipeline-diagram.html`.
- Cập nhật test:
  - Schema có bảng log mới.
  - Flow context có `0.1 Log retention cleanup`.
  - Dọn file log chỉ xóa `.log` quá hạn và hỗ trợ dry-run.

## Kiểm chứng

- Đã chạy `npm run log:cleanup:dry-run`.
  - Script chạy được.
  - Terminal hiển thị đúng `dryRun=true`.
  - Không xóa log thật.
- Đã chạy `npm test`.
  - Kết quả: 85 test pass, 0 fail.

## Quyết định vận hành

- Mặc định `LOG_DB_ENABLED=false` và `LOG_CLEANUP_DB_ENABLED=false` để hệ thống vẫn chạy an toàn khi database chưa setup.
- Khi muốn ghi log vào DB, chạy `db:setup` để tạo bảng log rồi bật `LOG_DB_ENABLED=true`.
- Khi muốn CronJob dọn cả bảng log DB, bật thêm `LOG_CLEANUP_DB_ENABLED=true`.
- Cron dọn log tách riêng với CronJob crawl chính để lịch crawl và lịch vệ sinh log không chặn nhau.

## Rủi ro còn lại

- Nếu bật DB logging trước khi database đã được setup, job không fail nhưng sẽ ghi WARN `db log write skipped` trong file log.
- `PipelineStepLog` hiện là bảng mở rộng cho event chi tiết; hiện tại hệ thống ghi tổng hợp vào `PipelineRunLog`, chưa ghi từng dòng INFO/WARN/ERROR vào DB để tránh DB phình quá nhanh.
