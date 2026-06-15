# Bổ sung Docker RabbitMQ và Redis cho mô hình microservices

## Mục tiêu

- Dựng hạ tầng Docker local cho RabbitMQ và Redis.
- Giữ cách chạy local scripts hiện tại, chưa chuyển sang worker queue thật.
- Chuẩn bị nền để các service/worker sau này dùng RabbitMQ làm hàng đợi task và Redis làm cache/state/token store.

## Thay đổi đã thực hiện

- Thêm `docker-compose.yml`.
  - Service `rabbitmq` dùng image `rabbitmq:3.13-management`.
  - Service `redis` dùng image `redis:7-alpine`.
  - Có volume riêng cho RabbitMQ và Redis.
  - Có healthcheck cho cả 2 container.
- Thêm `.dockerignore` để loại `node_modules`, `src/data`, `.env`, log và artifact runtime khỏi Docker context.
- Thêm `src/microservices/checkInfra.js`.
  - Kiểm tra TCP tới RabbitMQ theo `RABBITMQ_URL`.
  - Kiểm tra TCP tới Redis theo `REDIS_URL`.
  - Không cần thêm thư viện client ở bước này.
- Cập nhật `package.json`.
  - `infra:up`
  - `infra:down`
  - `infra:ps`
  - `infra:check`
- Cập nhật `.env` và `.env.example`.
  - Bổ sung port/user/pass Docker cho RabbitMQ.
  - Bổ sung port Docker cho Redis.
- Cập nhật `README.md` với mục hạ tầng Docker local.

## Xác minh

- Đang ở nhánh `feature/microservices-pipeline-config`, không phải `main`.
- `docker compose config`: hợp lệ.
- `npm test`: đạt, `70/70` test pass.
- `npm run infra:up`: đã pull image và khởi động container thành công.
- `npm run infra:ps`: RabbitMQ và Redis đều `healthy`.
- `npm run infra:check`: đạt.
  - RabbitMQ `localhost:5672`: OK.
  - Redis `localhost:6379`: OK.
  - RabbitMQ Management UI: `http://localhost:15672`.

## Lưu ý

- RabbitMQ là service/server chạy riêng, không phải chỉ là thư viện.
- Redis cũng là service/server chạy riêng.
- Ở bước này chưa thêm `amqplib` hoặc Redis client vào code crawl; worker queue thật sẽ làm ở bước tiếp theo.
- Docker hiện mới chạy RabbitMQ và Redis, chưa tách app thành nhiều container worker.

## Rủi ro còn lại

- User/pass RabbitMQ hiện là `guest/guest`, chỉ phù hợp local dev.
- Chưa có producer/consumer queue thật nên luồng crawl vẫn chạy theo npm scripts hiện tại.
- Cần bước tiếp theo để tạo queue client, publish task và worker service.
