# Báo cáo sửa lỗi pipeline full khi worker Hoso khởi động trước RabbitMQ

## Hiện tượng

`npm run pipeline:full` dừng ở bước `services:streaming` với lỗi:

```text
Error: streaming-hoso-worker-service exited with code 1
```

Log gốc của worker:

```text
connect ECONNREFUSED 172.18.0.2:5672
```

## Nguyên nhân

`runStreamingDockerPipeline.js` gọi `docker compose up -d rabbitmq redis` rồi start worker ngay. `up -d` có thể trả về trước khi RabbitMQ thật sự nhận kết nối ở cổng `5672`, làm worker Hoso chết ngay khi connect.

## Thay đổi

- `src/microservices/runStreamingDockerPipeline.js`
  - Thêm bước đợi infra Docker ready sau `docker compose up -d`.
  - RabbitMQ được kiểm bằng `rabbitmq-diagnostics -q ping`.
  - Redis được kiểm bằng `redis-cli ping`.
  - Export helper `waitForCommandReady` để test không cần Docker thật.
  - Thêm guard `if (process.argv[1]?.endsWith(...))` để file có thể import trong test mà không tự chạy pipeline.
- `src/microservices/rabbitMqClient.js`
  - Thêm retry khi connect RabbitMQ gặp lỗi transient: `ECONNREFUSED`, `ECONNRESET`, `ETIMEDOUT`, `ENOTFOUND`, `EAI_AGAIN`.
  - Không retry lỗi không transient như sai credential.
- `src/config/appConfig.js`
  - Thêm cấu hình `RABBITMQ_CONNECT_ATTEMPTS`, default `30`.
  - Thêm cấu hình `RABBITMQ_CONNECT_RETRY_DELAY_MS`, default `2000`.
- `README.md`
  - Ghi chú 2 biến retry RabbitMQ.
- `test/rabbitMqClient.test.js`
  - Test retry RabbitMQ client bằng fake AMQP client.
- `test/runStreamingDockerPipeline.test.js`
  - Test wait helper bằng fake command status.
- `test/runtimeOutputPaths.test.js`
  - Kiểm tra config retry RabbitMQ được expose.

## Kiểm chứng

- Targeted test:
  - `npm.cmd test -- test/rabbitMqClient.test.js test/runStreamingDockerPipeline.test.js test/runtimeOutputPaths.test.js`
  - Kết quả: 9/9 pass.
- Full test:
  - `npm.cmd test`
  - Kết quả: 155/155 pass.
- Docker infra:
  - `docker compose ps`
  - RabbitMQ và Redis đều `healthy`.
- Health probe giống runner mới:
  - `docker compose exec -T rabbitmq rabbitmq-diagnostics -q ping` -> `Ping succeeded`.
  - `docker compose exec -T redis redis-cli ping` -> `PONG`.
- Kiểm tra kết nối trong chính container Hoso worker:
  - `docker compose run --rm streaming-hoso-worker-service node -e "...connectRabbitMq..."`
  - Kết quả: `rabbit ok`.

## Rủi ro còn lại

- Chưa chạy lại toàn bộ `npm run pipeline:full` vì lệnh này sẽ crawl/live download và import DB, có thể mất nhiều thời gian và phụ thuộc credentials DB/proxy/portal.
- Fix này xử lý lỗi startup race với RabbitMQ. Nếu lần chạy full sau đó fail ở DB import hoặc endpoint live, đó là lỗi khác cần đọc log theo bước tương ứng.
