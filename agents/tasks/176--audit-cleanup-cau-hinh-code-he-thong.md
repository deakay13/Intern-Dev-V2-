# Báo cáo task 176 - Audit cleanup cấu hình và code hệ thống

## Mục tiêu

Rà soát hệ thống sau các thay đổi microservices/streaming để đảm bảo cấu hình, tài liệu, ignore file, comment định hướng và test vẫn đồng bộ; không thay đổi chức năng nghiệp vụ đang chạy.

## Thay đổi đã thực hiện

- Đồng bộ `.env` với `.env.example`: cả hai hiện có 151 biến cấu hình, không thiếu key.
- Cập nhật `SCHEDULED_PIPELINE_STEPS` trong `.env` và `README.md` về default hiện tại: `streaming,db:setup,db:import:procurement,db:import:contract-po`.
- Giữ `hsmt:extract` và `hsmt:files` là step custom/recovery, không còn nằm trong default vì `services:streaming` đã chạy post-streaming HSMT extract/files.
- Bổ sung 5 biến streaming còn thiếu trong `.env`: `STREAMING_RUN_ID`, `STREAMING_PUBLISH_PAGE_BATCH_SIZE`, `STREAMING_DETAIL_HSMT_BATCH_SIZE`, `STREAMING_WORKER_STOP_ON_DONE`, `STREAMING_PURGE_QUEUES_ON_START`.
- Thu gọn `.dockerignore` để loại khỏi Docker context các thư mục/file không cần build: `.github`, `agents`, `microservices-pipeline-diagram.html`.
- Bổ sung comment ngắn ở các điểm orchestration dễ nhầm:
  - Docker streaming chạy HSMT extract/files sau worker.
  - Local streaming giữ hành vi giống Docker.
  - Scheduled pipeline default đã bao gồm HSMT post-streaming trong step `streaming`.
  - Detail worker là nơi gom batch để phát task HSMT.

## File đã thay đổi

- `.env`
- `.dockerignore`
- `README.md`
- `src/microservices/runStreamingDockerPipeline.js`
- `src/microservices/runStreamingLocalPipeline.js`
- `src/microservices/runScheduledPipeline.js`
- `src/microservices/streamingWorker.js`

## Kết quả rà soát

- Không còn dấu vết `job:stage` hoặc `job-stage` trong script/tài liệu/cấu hình chính.
- `.gitignore` đã ignore runtime data/token/log/gzip qua `src/data/`, `.env`, `*.log`, `*.gz`.
- `.dockerignore` đã loại runtime data, env, log, gzip, git metadata và tài liệu agent khỏi build context.
- `process.env` phần lớn nằm tập trung trong `src/config/appConfig.js`; các ngoại lệ còn lại là CLI/scheduler/terminal progress có chủ đích.
- Các `console.log` còn lại là output CLI/job summary/progress, không phải debug thừa.
- Không thêm dependency mới.

## Kiểm tra

- `npm test`: 99/99 test pass.
- `npm run test:coverage`: 99/99 test pass.
  - Line coverage: 46.23%
  - Branch coverage: 74.43%
  - Function coverage: 50.43%
- `npm run services:build`: build thành công image `msc-pipeline-app:local`.

## Rủi ro còn lại

- Chưa thay đổi sâu các fetcher/worker live HTTP để tránh ảnh hưởng chức năng đang chạy. Nếu muốn nâng SOLID/coverage mạnh hơn nữa, bước tiếp theo nên là tách gateway HTTP/RabbitMQ/SQL bằng dependency injection có test mock riêng.
