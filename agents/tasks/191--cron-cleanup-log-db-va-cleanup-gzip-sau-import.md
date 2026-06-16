# Cron cleanup log DB và cleanup gzip sau import

## Mục tiêu

Bổ sung lịch dọn log vào 00:00, giữ lịch chạy pipeline đầy đủ vào 01:00, dọn cả log trong database, thêm bước dọn gzip sau khi import DB thành công và gom raw smart-search sau giải nén về một file NDJSON duy nhất.

## Thay đổi chính

- Cập nhật cấu hình scheduler:
  - `LOG_CLEANUP_CRON=0 0 * * *` để dọn log lúc 00:00.
  - `LOG_CLEANUP_DB_ENABLED=true` để dọn cả log file và log DB.
  - `SCHEDULED_PIPELINE_STEPS` chạy thêm `data:cleanup:gzip` sau các bước import DB.
- Thêm cấu hình dọn gzip:
  - `DATA_CLEANUP_GZIP_ENABLED`.
  - `DATA_CLEANUP_GZIP_DRY_RUN`.
- Thêm script runtime `src/runtime/cleanupGzipArtifacts.js` để xóa đệ quy chỉ các file `.gz` trong các thư mục gzip của hệ thống.
- Cập nhật `src/microservices/runScheduledPipeline.js` để pipeline full chỉ chạy cleanup gzip khi các bước trước đó thành công.
- Cập nhật raw smart-search:
  - Không ghi nhiều file `page-xxxx.ndjson` cho raw smart-search nữa.
  - Ghi một file tổng hợp `src/data/json/02-smart-search/raw/smart-search-pages.raw.ndjson`.
  - Mỗi dòng NDJSON gồm `pageNumber` và `response` của page đã giải nén từ gzip.
- Cập nhật tài liệu:
  - `README.md`.
  - `microservices-pipeline-diagram.html`.
  - `src/microservices/pipelineTopology.js`.
- Cập nhật test cho scheduler, output path, flow log context và gzip cleanup.

## File đã thay đổi

- `.env`
- `.env.example`
- `README.md`
- `microservices-pipeline-diagram.html`
- `package.json`
- `src/config/appConfig.js`
- `src/logging/flowLogContext.js`
- `src/microservices/pipelineTopology.js`
- `src/microservices/runScheduledPipeline.js`
- `src/runtime/cleanupGzipArtifacts.js`
- `src/scan/fetchBulkGzip.js`
- `test/cronScheduler.test.js`
- `test/gzipCleanup.test.js`
- `test/jobLogFile.test.js`
- `test/runtimeOutputPaths.test.js`

## Logic vận hành sau cập nhật

- 00:00: scheduler chạy job dọn log theo `LOG_CLEANUP_CRON`, gồm log file và log DB nếu bật `LOG_CLEANUP_DB_ENABLED=true`.
- 01:00: scheduler chạy pipeline full theo `SCHEDULER_CRON`.
- Pipeline full chạy tuần tự các bước trong `SCHEDULED_PIPELINE_STEPS`.
- Nếu streaming hoặc import DB lỗi, pipeline dừng tại bước lỗi và không xóa gzip.
- Nếu import DB thành công, bước `data:cleanup:gzip` xóa các file `.gz` để giảm dung lượng.
- NDJSON raw/clean/extracted và các file tải về như PDF, DOCX, RAR, ZIP vẫn được giữ lại.

## Ghi chú dữ liệu file HSMT

Các file PDF/DOCX/RAR/ZIP tải về không được lưu binary trực tiếp vào DB. DB chỉ lưu metadata, đường dẫn file, `fileId`, tên file và dữ liệu mapping liên quan. File thật vẫn nằm trong `src/data/json/05-hsmt/files/download/`.

## Đã kiểm tra

- `npm test`: pass 103/103.
- `npm run test:coverage`: pass 103/103.
- `npm run data:cleanup:gzip:dry-run`: chạy được, chỉ báo số lượng `.gz` sẽ xóa và không xóa thật.
- `docker compose config --quiet`: pass.
- `npm run microservices:topology -- --json`: topology load được.

## Rủi ro còn lại

- `data:cleanup:gzip` là thao tác xóa thật khi `DATA_CLEANUP_GZIP_DRY_RUN=false`; cần chạy dry-run trước nếu muốn kiểm tra số lượng file sẽ bị xóa.
- Cleanup log DB phụ thuộc kết nối SQL Server; nếu DB không sẵn sàng, job log cleanup sẽ ghi lỗi theo cơ chế hiện tại.
