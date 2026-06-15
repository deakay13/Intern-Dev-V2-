# Báo cáo task 165 - Triển khai CronJob scheduler chạy toàn hệ thống

## Mục tiêu

- Tạo CronJob thật để hệ thống có thể tự chạy theo lịch.
- CronJob phải chạy được pipeline đầy đủ theo cấu hình, có log và có lock chống chạy chồng.
- Cập nhật Docker Compose, `.env`, `.env.example`, README và HTML diagram.

## Thay đổi chính

- `src/microservices/cronScheduler.js`
  - Thêm scheduler daemon đọc `SCHEDULER_CRON`, `SCHEDULER_TIMEZONE`, `SCHEDULER_COMMAND`.
  - Hỗ trợ `scheduler:start` chạy chờ lịch.
  - Hỗ trợ `scheduler:run-now` chạy ngay một lần để test.
  - Có lock file để tránh chạy chồng phiên.
  - Ghi log `cron-scheduler-run-*.log` với `RESULT success/failed/skipped`.
  - Parser cron hỗ trợ 5 field, list, range, step, `0/7` cho Chủ nhật và logic OR chuẩn giữa day-of-month/day-of-week.

- `src/microservices/runScheduledPipeline.js`
  - Thêm runner `pipeline:full`.
  - Chạy các step trong `SCHEDULED_PIPELINE_STEPS`.
  - Mặc định chạy: streaming, HSMT extract, tải file kỹ thuật, preview DB, setup DB, import procurement, import contract-po.

- `src/microservices/runStreamingLocalPipeline.js`
  - Thêm runner streaming local cho scheduler chạy trong Docker.
  - Chạy auth, worker 3.1/3.2/4/5 và bulk publisher bằng các script hiện có.

- `package.json`
  - Thêm script:
    - `pipeline:streaming:local`
    - `pipeline:full`
    - `scheduler:start`
    - `scheduler:run-now`

- `docker-compose.yml`
  - Thêm `scheduler-service`.
  - Trong container, scheduler override streaming command thành `npm run pipeline:streaming:local` để không gọi Docker từ trong Docker.

- `.env` và `.env.example`
  - Bổ sung biến CronJob.
  - `.env` đã bật `SCHEDULER_ENABLED=true`.
  - Lịch mặc định: `0 1 * * *`, tức 01:00 hằng ngày theo `Asia/Ho_Chi_Minh`.

- `src/config/appConfig.js`
  - Bổ sung cấu hình command, run-on-start, poll, lock file, lock stale.

- `src/microservices/pipelineTopology.js`
  - Scheduler giờ có script thật `scheduler:start`.

- `src/logging/flowLogContext.js`
  - Thêm Flow 0 cho Cron scheduler.

- `README.md` và `microservices-pipeline-diagram.html`
  - Cập nhật hướng dẫn chạy CronJob và trạng thái mới.

## Cách chạy

Chạy daemon scheduler trên host:

```powershell
npm run scheduler:start
```

Chạy ngay một lần để test:

```powershell
npm run scheduler:run-now
```

Chạy scheduler bằng Docker:

```powershell
docker compose --profile streaming up -d rabbitmq redis scheduler-service
```

## Lưu ý vận hành

- `SCHEDULER_COMMAND=npm run pipeline:full` sẽ chạy đủ step 1-8 theo `SCHEDULED_PIPELINE_STEPS`.
- Nếu chỉ muốn crawl gzip, rút `SCHEDULED_PIPELINE_STEPS` còn `streaming` hoặc `streaming,hsmt:extract,hsmt:files`.
- Nếu tới lịch nhưng run cũ chưa xong, scheduler skip run mới và ghi log.
- Chưa chạy thật scheduler hoặc pipeline live trong task này để tránh cào web/import DB ngoài ý muốn.

## Kiểm chứng

- `node --check src\microservices\cronScheduler.js`: pass.
- `node --check src\microservices\runScheduledPipeline.js`: pass.
- `node --check src\microservices\runStreamingLocalPipeline.js`: pass.
- `npm test`: pass 82/82.
- `npm run microservices:topology`: pass, Scheduler hiện `script: scheduler:start`.
- `docker compose config --quiet`: pass.

## Rủi ro còn lại

- Cần rebuild Docker image trước khi chạy scheduler bằng Docker để container có code mới.
- Full pipeline có bước DB setup/import; nếu muốn chỉ tải gzip thì phải rút gọn `SCHEDULED_PIPELINE_STEPS`.
