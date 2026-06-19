# Theo dõi trạng thái services streaming

## Yêu cầu

Theo dõi các luồng Docker streaming đang chạy và tổng hợp trạng thái hiện tại.

## Kết quả kiểm tra

- `pnpm services:streaming` vẫn đang chạy qua tiến trình `node src/microservices/runStreamingDockerPipeline.js`.
- Các container worker đang chạy:
  - `streaming-detail-worker-service`
  - `streaming-contractor-result-worker-service`
  - `streaming-hoso-worker-service`
  - `streaming-hsmt-worker-service`
- `msc-rabbitmq` và `msc-redis` đang `healthy`.
- Luồng 2 đã hoàn tất:
  - 200 page smart-search.
  - 10.000 record.
  - Publish 10.000 task cho detail.
  - Publish 10.000 task cho contractor-result.
  - Publish 10.000 task cho hoso.
- RabbitMQ cho thấy queue đang giảm dần, các worker vẫn có consumer.
- Ghi nhận retry tạm thời ở detail/hồ sơ do non-gzip, `ECONNRESET`, `ETIMEDOUT`; chưa thấy hard fail trong log đã kiểm tra.

## File runtime đã sinh

- Smart-search gzip: 200 file.
- Detail gzip: khoảng 4.400 file.
- Contractor-result gzip: khoảng 8.786 file.
- Hồ sơ list gzip: khoảng 1.566 file.
- Hồ sơ detail gzip: khoảng 243 file.
- HSMT gzip: khoảng 4.303 file.
- JSON còn lại chủ yếu là `runtime-token.json`; dữ liệu crawl mới đang theo hướng gzip/NDJSON.

## Nhận định

Pipeline chưa bị đứng toàn hệ thống. Nút chậm hiện tại nằm ở Luồng 3.1 detail và Luồng 4 hồ sơ vì có retry/cooldown mạng. Luồng 3.2 contractor-result đang chạy nhanh hơn. Luồng 5 HSMT có consumer và đã sinh gzip, chưa thấy lỗi cứng trong log đã đọc.

## Rủi ro còn lại

- Nếu retry lặp lại nhiều lần trên cùng task, worker có thể mất thời gian do cooldown trước khi kết luận fail.
- Raw/clean NDJSON có thể chỉ xuất hiện sau khi stage/worker hoàn tất hoặc sau bước extract tương ứng.

## Cập nhật theo dõi tiếp

- Các container `detail`, `hoso`, `hsmt` vẫn `Up`; `contractor-result` đã xử lý xong và rời danh sách container chạy.
- RabbitMQ tại mốc kiểm tra:
  - `detail-tasks`: từ `2269 ready / 3 unacked` giảm còn `2210 ready / 3 unacked` sau khoảng 30 giây.
  - `hoso-tasks`: từ `7584 ready / 2 unacked` giảm còn `7557 ready / 2 unacked` sau khoảng 30 giây.
  - `hsmt-tasks`: từ `0 ready / 1 unacked` về `0 ready / 0 unacked`, consumer vẫn còn để chờ batch mới từ detail.
  - `contractor-result-tasks`: `0 ready / 0 unacked`, không còn consumer vì worker đã xong.
- Log mới nhất chỉ ghi nhận `WARN retry` do `ENON_GZIP_RESPONSE`, `ECONNRESET`, `ETIMEDOUT`; chưa thấy `ERROR` hoặc `RESULT failed`.

## Nhận định cập nhật

Hệ thống chưa bị dừng. Detail và hồ sơ vẫn đang tiến lên nhưng chậm do có retry/cooldown mạng. HSMT hiện đang rảnh vì chưa có batch mới, không phải lỗi chết worker.

## Cập nhật lúc 15:29:49 +07

- Runtime đã chạy khoảng 1 giờ 34 phút từ mốc bắt đầu `13:55`.
- Container còn chạy: `detail`, `hoso`, `hsmt`; `contractor-result` đã xong.
- RabbitMQ:
  - `detail-tasks`: `454 ready / 3 unacked`, gần xong.
  - `hoso-tasks`: `6769 ready / 2 unacked`, còn nhiều nhất và là nút kéo dài thời gian.
  - `hsmt-tasks`: `0 ready / 0 unacked`, worker còn sống để chờ tín hiệu kết thúc từ detail.
  - `contractor-result-tasks`: `0 ready / 0 unacked`.
- File runtime:
  - Tổng gzip: `33531`.
  - HSMT gzip: `9613`.
  - Hồ sơ gzip: `4006`.
- Hoso terminal progress đã lên khoảng `3025` task thành công, `failed=0`.
- Detail terminal progress đã lên khoảng `9375` task thành công, `failed=0`.

## Nhận định cập nhật lúc 15:29:49

Luồng chạy lâu vì Luồng 4 hồ sơ còn hơn 6.700 task và một số request list/detail bị timeout sau 60 giây rồi retry sau 30 giây. Detail gần xong; HSMT đã tải nhiều gzip nhưng còn chờ detail hoàn tất để đóng luồng.

## Phân loại retry

- Detail có các retry `attempt=1`:
  - `ENON_GZIP_RESPONSE`: endpoint trả response không có `content-encoding=gzip`.
  - `ECONNRESET`: socket mạng bị ngắt trước khi hoàn tất TLS.
  - `ETIMEDOUT`: request quá `60000ms`.
- Hồ sơ có các retry `attempt=1`:
  - Chủ yếu `ETIMEDOUT` ở `contract-list-*`.
  - Một số `ECONNRESET`.
  - Một trường hợp `ENON_GZIP_RESPONSE`.
- HSMT chưa ghi nhận retry trong log file đang theo dõi.
- Chưa thấy `attempt=2`, `attempt=3`, `ERROR`, hoặc `RESULT failed`.
- Queue vẫn giảm, nên retry hiện tại là lỗi mềm theo từng request, không phải lỗi dừng pipeline.

## Kiểm tra hoso worker lúc 15:38 +07

- `streaming-hoso-worker-service` vẫn `Up`.
- RabbitMQ còn `hoso-tasks`: `6445 ready / 2 unacked / 1 consumer`.
- Sau 30 giây giảm còn `6417 ready / 2 unacked / 1 consumer`.
- Terminal progress của hoso đã lên khoảng `processed=3475`, `success=3475`, `failed=0`.
- Log mới nhất có retry:
  - `contract-detail-fe0f2001-b3bd-41c0-abc2-8c2d3a2f81e2`
  - `ETIMEDOUT`
  - `attempt=1`
  - `retryInMs=30000`

## Nhận định hoso worker

Hoso worker không đứng. Worker đang tiến chậm vì có request `contract-detail-*` bị timeout sau 60 giây, sau đó chờ thêm 30 giây để retry. Queue vẫn giảm nên chưa phải deadlock hoặc worker chết.

## Đánh giá Luồng 4, 5, 5.1, 5.2 lúc 16:02 +07

- Docker còn chạy:
  - `streaming-hoso-worker-service`
  - `hsmt-files-service`
- RabbitMQ:
  - `hoso-tasks`: `5682 ready / 2 unacked / 1 consumer`.
  - `hsmt-tasks`, `detail-tasks`, `contractor-result-tasks`: `0`.
- Luồng 4 còn chậm vì còn nhiều task và có retry `ETIMEDOUT`/`ECONNRESET`; hiện đã tải khoảng `5536` gzip hồ sơ.
- Luồng 5 HSMT gzip đã xong:
  - `processed=10000`
  - `succeeded=10000`
  - `failed=0`
  - thời lượng log: `99.903` phút.
  - Thời lượng này bao gồm thời gian chờ Luồng 3.1 detail publish đủ batch HSMT.
- Luồng 5.1 HSMT extract đã xong:
  - `10000` gzip, `10000` rows.
  - `failed=0`.
  - thời lượng: `1.209` phút.
- Luồng 5.2 HSMT technical file đang chạy:
  - Danh sách file yêu cầu kỹ thuật: `3842` file.
  - Đã có file tải về: `297` file.
  - Cấu hình hiện tại: `HSMT_FILE_DOWNLOAD_CONCURRENCY=2`, `HSMT_FILE_DOWNLOAD_CHUNK_SIZE=100`, `REQUEST_TIMEOUT_MS=60000`, `RETRY_DELAY_MS=30000`, `HSMT_MAX_ATTEMPTS=12`.
  - Một số file PDF bị `AbortError: This operation was aborted`; mỗi file lỗi có thể giữ slot tải rất lâu do timeout 60 giây, retry 30 giây và tối đa 12 lần.

## So sánh với log cũ

- Log cũ lúc `02:17` chỉ có `67` task cho Luồng 4 và Luồng 5, nên hoàn tất rất nhanh.
- Lượt hiện tại chạy đủ `10000` task, không thể so sánh trực tiếp với lượt cũ.
- Log cũ của Luồng 5.2 nhanh vì phần lớn file đã `skipped` hoặc fail nhanh `ECONNREFUSED`; lượt hiện tại đang tải file thật qua `host.docker.internal:1234`, nên chậm hơn nhiều.

## Kết luận đánh giá

Luồng 5.1 không chậm. Luồng 5 thành công, nhưng thời gian bị kéo theo thời điểm Detail hoàn tất. Hai điểm kéo dài thật sự là Luồng 4 còn backlog lớn và Luồng 5.2 đang retry file download lớn/abort quá nhiều lần.

## Cập nhật thời gian lúc 16:37:44 +07

- Tổng runtime từ Luồng 1 bắt đầu `13:55:05` đến `16:37:44`: khoảng `2 giờ 42 phút 39 giây`.
- Luồng đã xong:
  - Luồng 1 auth token: `0.424` giây.
  - Luồng 2 smart-search bulk: `1.028` phút.
  - Luồng 3.1 detail: `99.191` phút, `10000/10000`, `failed=0`.
  - Luồng 3.2 contractor-result: `45.766` phút, `10000/10000`, `failed=0`.
  - Luồng 5 HSMT gzip: `99.903` phút, `10000/10000`, `failed=0`.
  - Luồng 5.1 HSMT extract: `1.209` phút, `10000` rows, `failed=0`.
- Luồng đang chạy:
  - Luồng 4 hồ sơ: chạy khoảng `2 giờ 42 phút 36 giây`; RabbitMQ còn `4644 ready / 2 unacked`, tức đã ack khoảng `5354/10000`.
  - Luồng 5.2 file HSMT: chạy khoảng `1 giờ 01 phút 26 giây`; đã có khoảng `1235/3842` file tải về.
- File tải HSMT hiện có:
  - `.pdf`: `745`
  - `.docx`: `366`
  - `.doc`: `58`
  - `.rar`: `41`
  - `.xlsx`: `10`
  - `.zip`: `15`

## Ước tính còn lại lúc 16:37:44 +07

- Luồng 4 còn khoảng `4646` task tính cả unacked; theo tốc độ hiện tại có thể còn khoảng `2 giờ 20 phút` đến `2 giờ 40 phút`.
- Luồng 5.2 còn khoảng `2607` file chưa có trên disk; theo tốc độ hiện tại có thể còn khoảng `2 giờ` đến `2 giờ 30 phút`, nhưng có thể lâu hơn nếu tiếp tục gặp file bị `AbortError` retry nhiều lần.
