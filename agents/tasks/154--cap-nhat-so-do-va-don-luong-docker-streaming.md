# Báo cáo cập nhật sơ đồ và dọn luồng Docker streaming

## Mục tiêu

- Cập nhật `microservices-pipeline-diagram.html` theo mô hình streaming hiện tại.
- Làm rõ Luồng 3.1 gom batch detail-ready trước khi đẩy sang Luồng 5.
- Dọn các script/service Docker job-stage cũ để tránh nhầm với luồng chính.
- Không xóa các script local/offline vẫn còn dùng cho recovery, extract, mapping và DB.

## Thay đổi chính

- `microservices-pipeline-diagram.html`
  - Viết lại sơ đồ theo đường Docker chính `npm run services:streaming`.
  - Bổ sung rõ 4 queue worker:
    - `detail-tasks`
    - `contractor-result-tasks`
    - `hoso-tasks`
    - `hsmt-tasks`
  - Cập nhật Luồng 3.2 contractor-result là worker riêng.
  - Cập nhật Luồng 3.1 gom `STREAMING_DETAIL_HSMT_BATCH_SIZE=100` trước khi publish một batch HSMT.
  - Cập nhật Luồng 5 nhận batch và chạy theo `HSMT_CONCURRENCY_PER_GROUP`, `HSMT_REQUEST_DELAY_MS`, prefetch `1`.
  - Bỏ mô tả cũ rằng contractor-result chưa tách hoặc HSMT tự tải lại detail.

- `package.json`
  - Dọn các script Docker job-stage cũ:
    - `services:pipeline`
    - `services:pipeline:skip-files`
    - `services:pipeline:download-files`
  - Cập nhật `services:build` sang build từ `auth-redis-service`.
  - Giữ `services:streaming` là lệnh Docker chính.

- `docker-compose.yml`
  - Viết lại gọn theo streaming-only.
  - Giữ hạ tầng:
    - `rabbitmq`
    - `redis`
  - Giữ các service chính:
    - `auth-redis-service`
    - `streaming-bulk-publisher-service`
    - `streaming-detail-worker-service`
    - `streaming-contractor-result-worker-service`
    - `streaming-hoso-worker-service`
    - `streaming-hsmt-worker-service`
  - Bỏ các service Docker job-stage cũ như `bulk-scan-service`, `detail-scan-service`, `hsmt-service`.

- `src/microservices/runDockerPipeline.js`
  - Xóa orchestrator Docker job-stage cũ vì không còn là luồng chính.

- `src/microservices/pipelineTopology.js`
  - Đổi metadata service id/name/script sang tên streaming hiện tại.
  - Luồng 1 dùng `auth:token:redis`.
  - Luồng 2 dùng `stream:bulk`.
  - Luồng 3.1/3.2/4/5 dùng `stream:worker:*`.

- `README.md`
  - Gộp lại hướng dẫn Docker thành `Docker Streaming Pipeline`.
  - Bỏ hướng dẫn `services:pipeline*` cũ.
  - Làm rõ các bước offline sau crawl vẫn chạy bằng script riêng.

## Những gì được giữ lại

- Các script `scan:gzip:*` vẫn được giữ vì còn dùng cho:
  - chạy local khi cần;
  - extract offline;
  - tải file yêu cầu kỹ thuật;
  - recovery hoặc rebuild dữ liệu.
- Các script `db:*` vẫn giữ vì là Luồng 6/7/8, nhưng không chạy trong bước crawl gzip streaming.

## Kiểm chứng

Đã chạy:

```powershell
node --check src/microservices/runStreamingDockerPipeline.js
node --check src/microservices/pipelineTopology.js
docker compose config --quiet
node --test test/microservicesTopology.test.js test/runtimeOutputPaths.test.js
npm test
npm run microservices:topology
npm run services:build
docker compose ps -a
```

Kết quả:

- `docker compose config --quiet`: pass.
- Test liên quan topology/runtime: pass `5/5`.
- Full test: pass `71/71`.
- Docker image build thành công:
  - `msc-pipeline-app:local`
  - Image ID: `0b9316c2b7e2`
  - Created: `2026-06-12 20:40:16 +0700`
  - Size: `471MB`
- `docker compose ps -a`: không có job container đang chạy; chỉ còn `msc-rabbitmq` và `msc-redis` cũ ở trạng thái exited.

## Rủi ro còn lại

- Chưa chạy lại full `services:streaming` sau khi dọn compose vì yêu cầu hiện tại là cập nhật/dọn và build, không chạy crawl.
- Các báo cáo task cũ trong `agents/tasks/**` vẫn nhắc tới đường job-stage vì đó là lịch sử thao tác, không phải tài liệu vận hành hiện tại.
