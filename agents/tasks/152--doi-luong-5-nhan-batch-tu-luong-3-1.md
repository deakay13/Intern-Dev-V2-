# Báo cáo đổi Luồng 5 nhận batch từ Luồng 3.1

## Mục tiêu

- Đổi cơ chế streaming giữa Luồng 3.1 và Luồng 5 theo ý tưởng batch pipeline.
- Luồng 3.1 không publish từng record HSMT riêng lẻ nữa, mà gom một cục detail-ready rồi publish một batch sang Luồng 5.
- Luồng 5 nhận batch, tự bung request và chạy theo cấu hình HSMT trong `.env` như `HSMT_CONCURRENCY_PER_GROUP` và `HSMT_REQUEST_DELAY_MS`.
- Chỉ build Docker sau khi sửa, không chạy Docker pipeline/container.

## Thay đổi đã thực hiện

- `src/config/appConfig.js`
  - Thêm cấu hình `MICROSERVICES_CONFIG.streaming.detailHsmtBatchSize`.
  - Default là `100`, tương ứng gom 100 detail record trước khi publish một batch HSMT.

- `.env.example`
  - Thêm `STREAMING_DETAIL_HSMT_BATCH_SIZE=100`.

- `src/microservices/streamingWorker.js`
  - Luồng 3.1 `detail` giờ gọi `fetchDetailTask` với `includeDetailJson=true`.
  - Sau khi detail task thành công hoặc skip hợp lệ, worker rút gọn field detail cần cho HSMT, không đẩy nguyên detail JSON lớn vào RabbitMQ.
  - Gom các detail-ready item vào buffer.
  - Khi buffer đạt `STREAMING_DETAIL_HSMT_BATCH_SIZE`, publish một message `type=batch` sang queue HSMT.
  - Khi detail queue nhận `done` và đã xử lý đủ task, flush batch cuối còn dư trước khi gửi `done` cho HSMT.
  - HSMT worker nhận batch và xử lý theo số record trong batch.
  - HSMT worker dùng prefetch `1` để không nhận nhiều batch cùng lúc làm nhân request vượt cấu hình HSMT trong `.env`.

- `src/scan/fetchHsmtGzip.js`
  - Thêm `fetchHsmtRequestBatch`.
  - Batch helper gom request theo group HSMT và chạy bằng `runWithAdaptiveConcurrency`.
  - Vẫn dùng đúng `HSMT_CONCURRENCY_PER_GROUP`, `HSMT_REQUEST_DELAY_MS`, `HSMT_GROUP_PARALLELISM`.

- `src/microservices/pipelineTopology.js`
  - Cập nhật mô tả Luồng 3.1 publish batch HSMT.
  - Cập nhật runtime metadata của Luồng 3.1 và Luồng 5.

- `test/microservicesTopology.test.js`
  - Bổ sung assert cho `hsmtBatchSize`.
  - Bổ sung assert HSMT streaming dùng `batchPrefetch=1`.

- `README.md`
  - Cập nhật mô tả streaming: Luồng 3.1 gom batch detail-ready, Luồng 5 nhận batch và chạy theo cấu hình HSMT.

## Luồng sau khi sửa

```text
Luồng 2
  -> tải 2 page, khoảng 100 smart-search record
  -> publish task sang Luồng 3.1 / 3.2 / 4

Luồng 3.1
  -> tải detail từng task theo cấu hình detail
  -> gom 100 detail-ready record
  -> publish 1 batch HSMT sang Luồng 5

Luồng 5
  -> nhận 1 batch HSMT
  -> build request HSMT theo group
  -> gọi endpoint HSMT theo HSMT_CONCURRENCY_PER_GROUP và HSMT_REQUEST_DELAY_MS
```

## Kiểm chứng

Đã chạy:

```powershell
node --check src/microservices/streamingWorker.js
node --check src/scan/fetchHsmtGzip.js
node --check src/config/appConfig.js
node --test test/microservicesTopology.test.js test/hsmtPayloadBuilder.test.js test/gzipSupport.test.js
npm test
```

Kết quả:

- Test liên quan: pass `12/12`.
- Full test: pass `71/71`.

## Docker build

Đã chạy:

```powershell
npm run services:build
```

Kết quả: chưa build được vì Docker daemon chưa chạy.

Lỗi:

```text
failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine
The system cannot find the file specified.
```

## Rủi ro còn lại

- Chưa có Docker image mới vì Docker Desktop/daemon chưa bật.
- Chưa chạy thử streaming thực tế theo batch mới vì yêu cầu hiện tại là chỉ build, không chạy Docker.
- Batch HSMT dùng message RabbitMQ lớn hơn task đơn, nhưng đã rút gọn detail fields để giảm kích thước message.
