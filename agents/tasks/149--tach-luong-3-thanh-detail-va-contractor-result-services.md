# Tách Luồng 3 thành Detail-only Service và Contractor-result Service

## Mục tiêu

Tách Luồng 3 đang gộp `detail + contractor-result` thành hai service riêng để chuẩn bị benchmark microservices chạy song song:

- Luồng 3.1: `detail-only-service`
- Luồng 3.2: `contractor-result-service`

Yêu cầu vận hành trong lượt này:

- Chỉ build lại Docker image.
- Không chạy `docker compose up -d`.
- Không chạy pipeline/crawl.
- Xóa Docker volume/runtime data cũ để lần chạy sau sạch.

## Thay đổi chính

### Luồng 3.1 Detail-only

Thêm script:

```text
npm run scan:gzip:detail-only
```

Entrypoint mới:

```text
src/scan/fetchDetailOnlyGzip.js
```

Lệnh này dùng lại `fetchDetailGzipByBidForm()` nhưng truyền `includeContractorResult=false`, nên chỉ tải detail chính và ghi raw detail.

### Luồng 3.2 Contractor-result

Thêm script:

```text
npm run scan:gzip:contractor-result
```

Entrypoint mới:

```text
src/scan/fetchContractorResultGzip.js
```

Lệnh này đọc input detail từ Luồng 2 và chỉ tải contractor-result vào:

```text
src/data/json/03-detail/contractor-result/gzip
src/data/json/03-detail/contractor-result/raw
```

### Streaming worker

Bổ sung worker streaming mới:

```text
npm run stream:worker:contractor-result
```

RabbitMQ streaming có thêm:

```text
routing key: task.contractor-result
queue: contractor-result-tasks
worker: contractorResult
```

Luồng 2 streaming publisher cũng publish thêm task cho contractor-result.

### Docker Compose

Thêm service:

```text
detail-only-service
contractor-result-service
streaming-contractor-result-worker-service
```

Giữ lại `detail-scan-service` cũ để tương thích lệnh legacy `scan:gzip:details`.

### Orchestration job-stage

`src/microservices/runDockerPipeline.js` được đổi để sau Luồng 2 sẽ start song song:

```text
detail-only-service
contractor-result-service
hoso-service
```

Sau khi `detail-only-service` xong, Luồng 5 `hsmt-service` có thể chạy ngay, không phải chờ contractor-result. `contractor-result-service` và `hoso-service` vẫn được kiểm tra kết quả trước khi pipeline đi tiếp.

## File đã thay đổi

- `package.json`
- `docker-compose.yml`
- `README.md`
- `src/logging/flowLogContext.js`
- `src/scan/fetchDetailGzip.js`
- `src/scan/fetchDetailOnlyGzip.js`
- `src/scan/fetchContractorResultGzip.js`
- `src/scan/detailContractorResultFetcher.js`
- `src/microservices/rabbitMqClient.js`
- `src/microservices/streamingBulkPublisher.js`
- `src/microservices/streamingWorker.js`
- `src/microservices/runStreamingDockerPipeline.js`
- `src/microservices/runDockerPipeline.js`
- `src/microservices/pipelineTopology.js`
- `test/microservicesTopology.test.js`
- `test/jobLogFile.test.js`

## Dọn dữ liệu cũ

Đã chạy:

```text
docker compose down -v --remove-orphans
```

Kết quả:

- Dừng và xóa `msc-rabbitmq`.
- Dừng và xóa `msc-redis`.
- Xóa volume `msc-pipeline_rabbitmq-data`.
- Xóa volume `msc-pipeline_redis-data`.
- Xóa network Compose cũ.

Đã xóa và tạo lại thư mục runtime:

```text
src/data/json
src/data/log
```

Sau khi dọn:

- `docker compose ps -a`: không còn container.
- `docker volume ls` theo pattern `msc-pipeline|rabbitmq|redis`: không còn volume cũ.
- `src/data/json` và `src/data/log`: rỗng.

## Build Docker

Đã chạy:

```text
npm run services:build
```

Kết quả:

- Build thành công image `msc-pipeline-app:local`.
- Không chạy `docker compose up -d`.
- Không chạy pipeline/crawl.

## Kiểm chứng

- `node --check src/scan/fetchDetailGzip.js`: đạt.
- `node --check src/scan/fetchDetailOnlyGzip.js`: đạt.
- `node --check src/scan/fetchContractorResultGzip.js`: đạt.
- `node --check src/microservices/streamingWorker.js`: đạt.
- `docker compose config --quiet`: đạt.
- Test liên quan topology/proxy/runtime path: đạt.
- `npm test`: đạt, 71/71 test pass.

## Lưu ý vận hành lần chạy sau

Vì runtime data đã xóa sạch, lần chạy sau cần bắt đầu từ Luồng 1 để lấy token mới và Luồng 2 để tạo lại `filtered.json`.

Pipeline Docker mới sẽ có thứ tự thực tế:

```text
Luồng 1
  -> Luồng 2
  -> chạy song song:
       Luồng 3.1 detail-only
       Luồng 3.2 contractor-result
       Luồng 4 hoso
  -> Luồng 5 sau khi Luồng 3.1 xong
  -> Luồng 5.1
  -> Luồng 5.2 nếu không skip
```

Chưa chạy benchmark thật trong lượt này theo đúng yêu cầu chỉ build.

## Rủi ro còn lại

- Cần chạy benchmark thực tế sau để đo tổng thời gian mới so với mốc cũ khoảng 2 giờ 34 phút.
- Nếu contractor-result fail trong khi HSMT đã chạy xong, orchestration vẫn sẽ báo fail trước khi đi tiếp extract/import.
- Streaming mode đã có worker contractor-result riêng, nhưng benchmark streaming đầy đủ nên chạy sau khi job-stage split ổn định.
