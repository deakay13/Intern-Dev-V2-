# Áp dụng streaming pipeline bằng RabbitMQ và Redis

## Mục tiêu

Bổ sung một chế độ chạy mới để Luồng 2 không phải tải xong toàn bộ `filtered.json` rồi các luồng sau mới bắt đầu. Chế độ mới cho phép Luồng 2 tải smart-search theo từng lô nhỏ, lọc `notifyNo`/`id`, rồi đẩy task sang RabbitMQ để Luồng 3, Luồng 4 và Luồng 5 xử lý song song trong khi Luồng 2 tiếp tục tải các trang kế tiếp.

Chế độ cũ vẫn được giữ nguyên để tránh thay đổi hành vi đang chạy ổn định.

## Kiến trúc đã bổ sung

```text
Luồng 1
  -> lấy runtime token
  -> ghi token vào file như cũ
  -> ghi thêm token vào Redis

Luồng 2 streaming publisher
  -> đọc token từ Redis, fallback file token nếu cần
  -> tải smart-search theo page
  -> cứ đủ STREAMING_PUBLISH_PAGE_BATCH_SIZE page thì ghi snapshot filtered
  -> publish task sang RabbitMQ:
       task.detail -> queue detail
       task.hoso   -> queue hoso
       task.hsmt   -> queue hsmt
  -> cuối luồng publish tín hiệu done cho từng queue

Luồng 3 streaming worker
  -> consume queue detail
  -> tải detail gzip theo từng notifyNo

Luồng 4 streaming worker
  -> consume queue hoso
  -> gọi list-contract-for-po
  -> tải detail-by-id-for-po nếu contract có dữ liệu

Luồng 5 streaming worker
  -> consume queue hsmt
  -> bảo đảm có raw detail cho notifyNo
  -> dựng payload HSMT
  -> tải 2 endpoint HSMT theo notifyNo
```

## File đã thay đổi

- `package.json`: thêm script `auth:token:redis`, `stream:bulk`, `stream:worker:*`, `services:streaming`; thêm dependency `amqplib` và `redis`.
- `pnpm-lock.yaml`: cập nhật lockfile theo dependency mới.
- `docker-compose.yml`: bổ sung các service Docker cho auth Redis, streaming publisher và 3 worker streaming.
- `.env.example`: thêm cấu hình streaming như `STREAMING_RUN_ID`, `STREAMING_PUBLISH_PAGE_BATCH_SIZE`, `STREAMING_WORKER_STOP_ON_DONE`, `STREAMING_PURGE_QUEUES_ON_START`.
- `README.md`: bổ sung hướng dẫn chạy streaming pipeline bằng Docker.
- `src/config/appConfig.js`: thêm nhóm cấu hình streaming trong `MICROSERVICES_CONFIG`.
- `src/auth/saveRuntimeTokenToRedis.js`: command lấy runtime token rồi ghi vào Redis.
- `src/microservices/runtimeTokenStore.js`: lớp lưu/đọc token từ Redis, có fallback về file token hiện tại.
- `src/microservices/rabbitMqClient.js`: gateway RabbitMQ để khai báo exchange, queue, routing key và publish/parse message JSON.
- `src/microservices/streamingBulkPublisher.js`: Luồng 2 streaming publisher.
- `src/microservices/streamingWorker.js`: worker dùng chung cho Luồng 3, Luồng 4 và Luồng 5.
- `src/microservices/runStreamingDockerPipeline.js`: orchestration chạy Docker cho chế độ streaming.
- `src/scan/fetchBulkGzip.js`: export thêm hàm fetch từng page để streaming publisher dùng lại logic hiện có.
- `src/scan/fetchDetailGzip.js`: export task-level fetch cho Luồng 3.
- `src/scan/fetchHoSoGzip.js`: export task-level fetch cho Luồng 4.
- `src/scan/fetchHsmtGzip.js`: export task-level fetch và helper cần cho Luồng 5.

## Lệnh chạy mới

```bash
npm run services:streaming
```

Lệnh này sẽ:

1. Khởi động RabbitMQ và Redis bằng Docker Compose.
2. Chạy Luồng 1 để lấy token và ghi token vào Redis.
3. Khởi động worker Luồng 3, Luồng 4, Luồng 5.
4. Chạy Luồng 2 streaming publisher để vừa tải vừa publish task.
5. Chờ worker nhận tín hiệu `done` rồi kết thúc.

## Cấu hình an toàn

- `STREAMING_PUBLISH_PAGE_BATCH_SIZE=2`: mặc định 2 page x 50 record, tương đương khoảng 100 record thì đẩy task một lần.
- `STREAMING_WORKER_STOP_ON_DONE=true`: worker tự dừng khi nhận message `done`.
- `STREAMING_PURGE_QUEUES_ON_START=true`: dọn queue cũ khi bắt đầu để tránh worker ăn lại task của lần chạy trước.
- Luồng 1 và Luồng 2 vẫn có thể chạy bằng IP máy như cấu hình hiện tại; proxy pool của các luồng còn lại giữ theo cấu hình đã có.

## Ghi chú kỹ thuật

- Build Docker image mới không làm thay đổi container luồng cũ đang chạy. Container cũ vẫn dùng image digest tại thời điểm nó được tạo; image mới chỉ được dùng cho container khởi động sau.
- Luồng 5 cần dữ liệu raw detail để dựng payload HSMT. Trong streaming mode, HSMT worker sẽ kiểm tra/tải detail cho đúng `notifyNo` trước khi gọi HSMT. Cách này giúp Luồng 5 không phụ thuộc tuyệt đối vào việc Luồng 3 đã xử lý xong chưa, nhưng có thể tạo thêm lượt kiểm tra hoặc tải detail nếu gzip chưa tồn tại.
- Mỗi queue hiện nhận một message `done`. Nếu sau này scale nhiều container worker cho cùng một queue, cần đổi cơ chế stop sang số lượng `done` tương ứng hoặc dùng control queue riêng.
- Chế độ streaming mới chưa thay thế script cũ; đây là đường chạy riêng để có thể thử nghiệm an toàn.

## Kiểm chứng đã thực hiện

- `node --check src/microservices/streamingBulkPublisher.js`: đạt.
- `node --check src/microservices/streamingWorker.js`: đạt.
- `node --check src/microservices/runStreamingDockerPipeline.js`: đạt.
- `docker compose config --quiet`: đạt.
- `npm test`: đạt, 71/71 test pass.
- `npm run services:build`: build Docker image thành công với dependency `amqplib` và `redis`.
- Import module streaming bằng Node ESM: đạt.
- Kiểm tra syntax trong container Docker cho publisher và worker: đạt.

## Chưa chạy full streaming

Chưa chạy `npm run services:streaming` full vì container Luồng 3 cũ vẫn đang chạy. Nếu chạy full streaming ngay lúc này, hệ thống sẽ tạo thêm tải song song lên nguồn dữ liệu và có thể làm log khó đánh giá. Nên đợi Luồng 3 cũ kết thúc hoặc dừng chủ động trước khi test full streaming.

## Rủi ro còn lại

- Cần một lần chạy thử full streaming sau khi luồng cũ dừng để đo thực tế: tốc độ, tỉ lệ retry, lỗi proxy, và khả năng chia task giữa các worker.
- Nếu nhiều worker cùng loại được scale lên, cần nâng cơ chế tín hiệu `done` để tất cả worker đều dừng sạch.
- HSMT streaming có thể phát sinh tải detail bổ sung do yêu cầu raw detail trước khi gọi endpoint HSMT.
