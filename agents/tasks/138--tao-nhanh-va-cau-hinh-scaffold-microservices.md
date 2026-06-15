# Báo cáo tạo nhánh và cấu hình scaffold microservices

## Mục tiêu

- Tạo nhánh mới để phát triển mô hình microservices.
- Bổ sung cấu hình nền cho Redis, RabbitMQ, Object Storage, Proxy Manager và Scheduler.
- Giữ pipeline local hiện tại hoạt động bình thường khi chưa bật microservices thật.

## Nhánh đã tạo

- `feature/microservices-pipeline-config`

## Thay đổi đã thực hiện

- Thêm `MICROSERVICES_CONFIG` trong `src/config/appConfig.js`.
- Bổ sung block cấu hình microservices vào `.env` và `.env.example`.
- Bổ sung test đọc cấu hình microservices trong `test/runtimeOutputPaths.test.js`.
- Cập nhật `KIEU_TRUC_MICROSERVICES_PIPELINE.md` để ghi rõ nhánh này đã có scaffold cấu hình.

## Cấu hình đã thêm

- Microservices mode:
  - `MICROSERVICES_ENABLED`
  - `SERVICE_NAME`
  - `DEPLOYMENT_MODE`
- Scheduler:
  - `SCHEDULER_ENABLED`
  - `SCHEDULER_CRON`
  - `SCHEDULER_TIMEZONE`
- Redis:
  - `REDIS_URL`
  - `REDIS_KEY_PREFIX`
  - `REDIS_RUNTIME_TOKEN_KEY`
  - `REDIS_RUNTIME_TOKEN_TTL_SECONDS`
- RabbitMQ:
  - `RABBITMQ_URL`
  - `RABBITMQ_EXCHANGE`
  - `RABBITMQ_DLX`
  - `RABBITMQ_PREFETCH`
  - `QUEUE_*`
- Object Storage:
  - `OBJECT_STORAGE_PROVIDER`
  - `OBJECT_STORAGE_ENDPOINT`
  - `OBJECT_STORAGE_REGION`
  - `OBJECT_STORAGE_BUCKET`
  - `OBJECT_STORAGE_KEY_PREFIX`
  - `OBJECT_STORAGE_FORCE_PATH_STYLE`
  - `OBJECT_STORAGE_ACCESS_KEY_ID`
  - `OBJECT_STORAGE_SECRET_ACCESS_KEY`
- Proxy Manager:
  - `PROXY_MANAGER_ENABLED`
  - `PROXY_MANAGER_URL`
  - `PROXY_MANAGER_LEASE_TTL_MS`
  - `PROXY_MANAGER_REQUEST_TIMEOUT_MS`
  - `PROXY_MANAGER_DEFAULT_COOLDOWN_MS`
  - `PROXY_MANAGER_ENDPOINT_QUOTA_KEYS`

## Kiểm tra đã chạy

- `git branch --show-current`: đang ở `feature/microservices-pipeline-config`.
- `node --check src/config/appConfig.js`: pass.
- Kiểm tra `.env` và `.env.example` có các key microservices chính: pass.
- `npm test`: pass 64/64 test.

## Rủi ro còn lại

- Đây mới là scaffold cấu hình, chưa triển khai Redis/RabbitMQ/Object Storage/Proxy Manager client thật.
- `MICROSERVICES_ENABLED=false` nên pipeline vẫn chạy bằng npm scripts local hiện tại.
- Worktree hiện có nhiều thay đổi và file untracked từ các task trước; nhánh mới đang giữ nguyên toàn bộ trạng thái đó.
