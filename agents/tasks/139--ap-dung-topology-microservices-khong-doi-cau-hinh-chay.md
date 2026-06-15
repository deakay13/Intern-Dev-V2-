# Báo cáo áp dụng topology microservices không đổi cấu hình chạy

## Mục tiêu

- Bắt đầu áp dụng mô hình trong `microservices-pipeline-diagram.html` vào codebase.
- Giữ nguyên các cấu hình request, concurrency, delay hiện tại.
- Chưa bật Redis/RabbitMQ/Object Storage/Proxy Manager runtime thật.
- Tạo lớp topology/contract để các bước tách service sau này dùng chung.

## Thay đổi đã thực hiện

- Thêm `src/microservices/pipelineTopology.js`:
  - Khai báo service theo sơ đồ microservices.
  - Khai báo dependency Luồng 1-8.
  - Khai báo queue consume/produce.
  - Khai báo object storage key layout.
  - Đánh dấu service nào cần runtime token và proxy.
  - Runtime config của từng service lấy trực tiếp từ `SCAN_CONFIG`, không hard-code số request/delay mới.
- Thêm `src/microservices/printPipelineTopology.js`:
  - In topology dạng text.
  - Hỗ trợ `--json`.
- Thêm npm script:
  - `microservices:topology`
- Thêm `test/microservicesTopology.test.js`:
  - Kiểm tra dependency theo sơ đồ.
  - Kiểm tra topology giữ nguyên request/delay từ `SCAN_CONFIG`.
  - Kiểm tra queue và proxy dependency.
- Cập nhật `KIEU_TRUC_MICROSERVICES_PIPELINE.md`:
  - Bổ sung lệnh xem topology.

## Cấu hình không thay đổi

Các giá trị như sau vẫn đọc từ `.env` và `SCAN_CONFIG` hiện tại:

- `CONCURRENCY`
- `DETAIL_GROUP_PARALLELISM`
- `DETAIL_CONCURRENCY_PER_GROUP`
- `DETAIL_REQUEST_DELAY_MS`
- `CONTRACT_PO_LIST_CONCURRENCY`
- `CONTRACT_PO_DETAIL_CONCURRENCY`
- `CONTRACT_PO_LIST_REQUEST_DELAY_MS`
- `CONTRACT_PO_DETAIL_REQUEST_DELAY_MS`
- `HSMT_GROUP_PARALLELISM`
- `HSMT_CONCURRENCY_PER_GROUP`
- `HSMT_REQUEST_DELAY_MS`
- `HSMT_FILE_DOWNLOAD_CONCURRENCY`
- `HSMT_FILE_DOWNLOAD_DELAY_MS`

## Kiểm tra đã chạy

- `node --check src/microservices/pipelineTopology.js`: pass.
- `node --check src/microservices/printPipelineTopology.js`: pass.
- `npm run microservices:topology`: pass, in được topology.
- `npm test`: pass 67/67 test.

## Trạng thái hiện tại

- `MICROSERVICES_ENABLED=false`
- `DEPLOYMENT_MODE=local-scripts`
- Pipeline local vẫn chạy bằng npm scripts hiện tại.
- Mô hình microservices đã được đưa vào code dưới dạng topology/contract, chưa thay đổi runtime crawler/import.

## Rủi ro còn lại

- Chưa có RabbitMQ consumer/producer thật.
- Chưa có Redis token store thật.
- Chưa có Object Storage adapter thật.
- Chưa có Proxy Manager client thật.
- Các bước này nên triển khai lần lượt sau khi topology đã ổn định.
