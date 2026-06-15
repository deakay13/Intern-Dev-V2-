# Áp dụng streaming batch 100 cho Luồng 2

## Mục tiêu

Áp dụng đúng ý tưởng:

```text
Luồng 2 tải smart-search khoảng 1-100 record
  -> giải nén/lọc
  -> publish task cho Luồng 3.1, 3.2 và 4
  -> Luồng 2 tiếp tục tải batch tiếp theo
```

Đồng thời chỉnh dependency HSMT để Luồng 5 nhận task sau khi detail của từng record đã sẵn sàng.

## Thay đổi chính

### Luồng 2 streaming publisher

File:

```text
src/microservices/streamingBulkPublisher.js
```

Thay đổi:

- Không publish task theo từng page lẻ nữa.
- Gom theo `STREAMING_PUBLISH_PAGE_BATCH_SIZE`.
- Mặc định `STREAMING_PUBLISH_PAGE_BATCH_SIZE=2`, với `PAGE_SIZE=50` thì tương đương khoảng 100 record mỗi batch.
- Sau mỗi batch, publish task cho:
  - `detail-tasks` -> Luồng 3.1
  - `contractor-result-tasks` -> Luồng 3.2
  - `hoso-tasks` -> Luồng 4
- Luồng 2 không publish thẳng `hsmt-tasks` nữa.

### Luồng 3.1 detail worker

File:

```text
src/microservices/streamingWorker.js
```

Thay đổi:

- Sau khi detail task xử lý xong và không failed, detail worker publish `hsmt-task` cho Luồng 5.
- Nếu detail task bị failed, không publish HSMT task cho record đó.
- Khi detail worker nhận `done`, nó publish tiếp `done` cho queue HSMT để HSMT worker dừng sau khi drain hết task.

### Luồng 5 HSMT worker

Không còn nhận task trực tiếp từ Luồng 2 trong streaming mode. HSMT task đến từ Luồng 3.1 sau khi detail đã sẵn sàng.

## Luồng streaming sau thay đổi

```text
Luồng 1
  -> auth-redis-service ghi token vào Redis

Luồng 2
  -> tải smart-search theo batch page
  -> batch 2 page ~ 100 record
  -> publish:
       task.detail
       task.contractor-result
       task.hoso

Luồng 3.1
  -> consume detail-tasks
  -> tải detail gzip/raw
  -> xong record nào publish hsmt-task record đó

Luồng 3.2
  -> consume contractor-result-tasks
  -> tải contractor-result song song

Luồng 4
  -> consume hoso-tasks
  -> tải Contract PO song song

Luồng 5
  -> consume hsmt-tasks từ Luồng 3.1
  -> tải HSMT khi detail đã sẵn sàng
```

## File đã thay đổi

- `src/microservices/streamingBulkPublisher.js`
- `src/microservices/streamingWorker.js`
- `README.md`

## Kiểm chứng

- `node --check src/microservices/streamingBulkPublisher.js`: đạt.
- `node --check src/microservices/streamingWorker.js`: đạt.
- `node --test test/microservicesTopology.test.js test/jobLogFile.test.js`: đạt, 8/8 test pass.
- `npm test`: đạt, 71/71 test pass.
- `docker compose config --quiet`: đạt.
- `npm run services:build`: build image `msc-pipeline-app:local` thành công.
- `docker compose ps -a`: không có container nào đang chạy.

## Ghi chú vận hành

- Chưa chạy pipeline/crawl trong lượt này.
- Image Docker đã build lại để lần sau chạy `npm run services:streaming` sẽ dùng logic batch mới.
- Nếu muốn batch lớn hơn hoặc nhỏ hơn, chỉnh `STREAMING_PUBLISH_PAGE_BATCH_SIZE`.
- Với cấu hình hiện tại, `2 page x 50 record = khoảng 100 record`.

## Rủi ro còn lại

- Cơ chế `done` hiện phù hợp khi mỗi queue có một worker chính. Nếu scale nhiều container cho cùng một queue, cần gửi nhiều `done` hoặc dùng control queue riêng.
- HSMT phụ thuộc detail worker; nếu detail task failed thì HSMT task tương ứng sẽ không được publish, đúng về dependency nhưng cần theo dõi số lượng failed khi benchmark.
