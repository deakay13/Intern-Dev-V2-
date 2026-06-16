# Fix nghẽn retry streaming bằng prefetch theo worker

## Bối cảnh

Lần chạy `npm run pipeline:full` bị retry hàng loạt ở Luồng 3, Luồng 3.2 và Luồng 4. Log cho thấy lỗi chính là `ETIMEDOUT` sau `60000ms`, không phải HTTP `429` hoặc `500`. Direct và proxy đơn lẻ đều gọi được endpoint, nên nguyên nhân hợp lý là tổng request đồng thời quá cao khi nhiều worker streaming chạy cùng lúc.

## Thay đổi đã thực hiện

- Thêm cấu hình RabbitMQ prefetch riêng theo worker:
  - `RABBITMQ_PREFETCH_DETAIL`
  - `RABBITMQ_PREFETCH_CONTRACTOR_RESULT`
  - `RABBITMQ_PREFETCH_HOSO`
  - `RABBITMQ_PREFETCH_HSMT`
- Streaming worker áp prefetch riêng trước khi consume queue và ghi `prefetch` vào log start.
- Hạ profile an toàn trong `.env` và `.env.example`:
  - `RABBITMQ_PREFETCH=3`
  - `RABBITMQ_PREFETCH_DETAIL=3`
  - `RABBITMQ_PREFETCH_CONTRACTOR_RESULT=3`
  - `RABBITMQ_PREFETCH_HOSO=2`
  - `RABBITMQ_PREFETCH_HSMT=1`
  - Detail script: `DETAIL_GROUP_PARALLELISM=2`, `DETAIL_CONCURRENCY_PER_GROUP=2`, `DETAIL_REQUEST_DELAY_MS=250`
  - Contract PO: `CONTRACT_PO_*_CONCURRENCY=3`, `CONTRACT_PO_*_REQUEST_DELAY_MS=250`
- Cập nhật topology để expose `workerPrefetch` ở shared resources và runtime từng service.
- Cập nhật `README.md` và `microservices-pipeline-diagram.html` theo cấu hình mới.
- Bổ sung test cho config/topology prefetch.

## File đã thay đổi trong task này

- `.env`
- `.env.example`
- `README.md`
- `microservices-pipeline-diagram.html`
- `src/config/appConfig.js`
- `src/microservices/pipelineTopology.js`
- `src/microservices/streamingWorker.js`
- `test/runtimeOutputPaths.test.js`
- `test/microservicesTopology.test.js`

## Xác minh

- Đã chạy `npm test`: 99/99 test pass.
- Đã chạy `npm run services:build`: build image `msc-pipeline-app:local` thành công.
- Đã chạy `docker compose ps`: không có container nào đang chạy sau build.

## Rủi ro còn lại

- Chưa chạy lại full pipeline sau khi hạ tải vì người dùng chưa yêu cầu chạy lại.
- Profile mới ưu tiên ổn định nên tốc độ có thể chậm hơn cấu hình 10/10 cũ. Sau khi chạy ổn, có thể tăng dần prefetch hoặc concurrency từng luồng để benchmark.
