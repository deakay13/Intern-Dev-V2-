# Đánh giá tốc độ các luồng gzip

## Phạm vi

Báo cáo này đánh giá 3 luồng hiện tại:

1. Lấy runtime token.
2. Bulk search gzip, tạo `filtered.json` và 3 file nhóm API.
3. Detail gzip theo 3 nhóm API.

Số liệu dưới đây lấy từ các lần chạy thực tế trong phiên làm việc này. Riêng luồng detail nhóm lớn có nhiều lần resume do web trả HTML, timeout hoặc reset kết nối, nên thời gian được ghi theo từng lần chạy quan sát được thay vì coi là benchmark sạch.

## Kết quả hiện tại

- Auth token:
  - Lệnh/chế độ đã chạy: `node src/auth/getRuntimeToken.js`.
  - Output: `src/data/json/auth/runtime-token.json`.
  - Thời gian quan sát: khoảng 1.6 giây khi thành công.
  - Ghi chú: có một lần refresh sau đó fail với `fetch failed`, khả năng do network/source tạm chặn.

- Bulk search gzip:
  - Lệnh/chế độ đã chạy: `FORCE_REFRESH=false node src/scan/fetchBulkGzip.js`.
  - Output: 200 file page gzip, `filtered.json`, 3 file nhóm API.
  - Thời gian quan sát: khoảng 1.4 giây.
  - Ghi chú: lần này dùng resume từ 200 gzip page đã có, `pagesFetched=0`, nên chủ yếu là đọc/giải nén/merge/chia nhóm.

- Detail `ttc-vk-adb`:
  - Lệnh/chế độ đã chạy: `DETAIL_ENABLED_BID_FORMS=KHAC`.
  - Output: 6 file `.gz`.
  - Thời gian quan sát: khoảng 1.5 giây.
  - Ghi chú: chạy nhỏ, hoàn tất 6/6.

- Detail `detail`:
  - Lệnh/chế độ đã chạy: `DETAIL_ENABLED_BID_FORMS=CGTTRG`.
  - Output: 1936 file `.gz`.
  - Thời gian quan sát: khoảng 7.6 phút tính cả lần fail/retry; lần resume hoàn tất khoảng 3.8 phút.
  - Ghi chú: có `ECONNRESET` và bị interrupt, nhưng process nền tiếp tục chạy và hoàn tất đủ file.

- Detail `ttc-ldt`:
  - Lệnh/chế độ đã chạy: `DETAIL_ENABLED_BID_FORMS=CGTT,CHCT,DTHC,DTRR,TVCN`.
  - Output: 8058 file `.gz`.
  - Thời gian quan sát: khoảng 83.5 phút tổng các lần resume.
  - Ghi chú: lần ổn định nhất dùng `CONCURRENCY=1`, `REQUEST_TIMEOUT_MS=60000`, `DETAIL_REQUEST_DELAY_MS=800`.

- Detail resume sau khi đủ file:
  - Lệnh/chế độ đã chạy: `DETAIL_GROUP_PARALLELISM=3`, `DETAIL_CONCURRENCY_PER_GROUP=2`.
  - Output: skip 10000/10000 file hợp lệ.
  - Thời gian quan sát: khoảng 3.3 giây.
  - Ghi chú: đây không phải thời gian tải thật, chỉ là kiểm tra resume/skip.

## Đánh giá chạy 3 group song song

Lưu ý: chưa có benchmark tải mới hoàn toàn với 3 group song song, vì hiện 10000 file detail đã có đủ. Lần chạy thử code mới chỉ kiểm tra resume/skip, không đo tốc độ tải thật.

- Cấu hình đã chạy thử:
  - `DETAIL_GROUP_PARALLELISM=3`.
  - `DETAIL_CONCURRENCY_PER_GROUP=2`.
  - `DETAIL_FORCE_REFRESH=false`.
  - Kết quả: 3 group khởi động cùng lúc và skip 10000/10000 file hợp lệ trong khoảng 3.3 giây.

- Nếu chạy tải mới với cấu hình an toàn:
  - Cấu hình đề xuất:
    - `DETAIL_GROUP_PARALLELISM=3`.
    - `DETAIL_CONCURRENCY_PER_GROUP=1`.
    - `DETAIL_REQUEST_DELAY_MS=800`.
    - `REQUEST_TIMEOUT_MS=60000`.
  - Tổng request đồng thời tối đa: 3 request.
  - Thời gian dự kiến sẽ gần bằng nhóm chậm nhất, tức là chủ yếu phụ thuộc `ttc-ldt` 8058 records.
  - Vì `ttc-ldt` lớn hơn nhiều so với 2 nhóm còn lại, chạy 3 group song song không thể nhanh hơn quá nhiều so với thời gian chạy riêng `ttc-ldt`.
  - Ước lượng thận trọng: khoảng 75-90 phút nếu web ổn định tương tự lần đã chạy.

- Nếu chạy tải mới với cấu hình nhanh hơn:
  - Cấu hình có thể thử:
    - `DETAIL_GROUP_PARALLELISM=3`.
    - `DETAIL_CONCURRENCY_PER_GROUP=2`.
    - `DETAIL_REQUEST_DELAY_MS=500`.
    - `REQUEST_TIMEOUT_MS=60000`.
  - Tổng request đồng thời tối đa: 6 request.
  - Lý thuyết có thể giảm thời gian đáng kể cho `ttc-ldt`, nhưng nguồn đã từng trả HTML và reset kết nối khi request dồn.
  - Ước lượng thực tế: có thể nhanh hơn, nhưng rủi ro phải retry/cooldown cao; nếu bị block nhiều thì tổng thời gian có thể không giảm.

- Điểm cần nhớ:
  - `ttc-vk-adb` chỉ có 6 records, chạy song song hay không gần như không ảnh hưởng tổng thời gian.
  - `detail` có 1936 records, chạy song song giúp nó hoàn tất trong lúc `ttc-ldt` vẫn đang chạy.
  - `ttc-ldt` có 8058 records, đây là nút cổ chai chính.
  - Tốc độ tổng thể nên tối ưu quanh endpoint `lcnt_tbmt_ttc_ldt`, không phải quanh 2 group nhỏ.

- Kết luận riêng cho chạy 3 group:
  - Code hiện đã hỗ trợ đúng mô hình 3 group chạy cùng lúc.
  - Về hiệu năng, lợi ích chính là không phải chờ xong `ttc-ldt` rồi mới chạy `detail`.
  - Về tổng thời gian, vẫn bị giới hạn bởi `ttc-ldt`.
  - Cấu hình nên dùng để chạy thật lần tới là `DETAIL_GROUP_PARALLELISM=3`, `DETAIL_CONCURRENCY_PER_GROUP=1`, `DETAIL_REQUEST_DELAY_MS=800`.
  - Chỉ nên tăng `DETAIL_CONCURRENCY_PER_GROUP=2` sau khi có failure log và cooldown để tránh một response HTML làm hỏng cả batch.

## Số lượng file hiện tại

- Search page gzip:
  - Path: `src/data/json/gzip/*.gz`.
  - Số file: 200.

- `ttc-ldt` detail:
  - Path: `src/data/json/detail/gzip/ttc-ldt/*.gz`.
  - Số file: 8058.

- `ttc-vk-adb` detail:
  - Path: `src/data/json/detail/gzip/ttc-vk-adb/*.gz`.
  - Số file: 6.

- `detail` detail:
  - Path: `src/data/json/detail/gzip/detail/*.gz`.
  - Số file: 1936.

Tổng detail gzip hiện tại: 10000 file.

## Luồng chi tiết hiện tại

Luồng detail đã được đổi sang chạy song song theo nhóm API:

- `ttc-ldt`: `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN`.
- `ttc-vk-adb`: `KHAC`.
- `detail`: `CGTTRG`.

Các biến điều khiển:

```env
DETAIL_GROUP_PARALLELISM=3
DETAIL_CONCURRENCY_PER_GROUP=1
DETAIL_REQUEST_DELAY_MS=0
DETAIL_FORCE_REFRESH=false
```

Ý nghĩa:

- `DETAIL_GROUP_PARALLELISM=3`: cho phép 3 nhóm chạy cùng lúc.
- `DETAIL_CONCURRENCY_PER_GROUP=1`: mỗi nhóm chạy tối đa 1 request cùng lúc.
- Tổng request đồng thời tối đa bằng `DETAIL_GROUP_PARALLELISM * DETAIL_CONCURRENCY_PER_GROUP`.
- `DETAIL_REQUEST_DELAY_MS` thêm delay sau mỗi request tải mới trong từng nhóm.

## Đánh giá tối ưu

Chưa tối ưu hoàn toàn nếu mục tiêu là tốc độ tối đa. Tuy nhiên cấu hình đang hợp lý hơn cho nguồn này vì web có dấu hiệu giới hạn/rớt kết nối khi request quá nhanh.

Những điểm đã tốt:

- Có resume: file `.gz` đã có và parse JSON hợp lệ thì skip.
- Output chia theo 3 nhóm API, dễ chạy riêng hoặc song song.
- Timeout đã được coi là retryable.
- Có delay cấu hình được để giảm bị chặn.
- Có group-level parallelism và per-group concurrency.

Điểm chưa tối ưu:

- Nếu một record liên tục trả HTML không phải JSON, cả group vẫn có thể fail.
- Chưa có failure log riêng để bỏ qua record lỗi sau N lần và tiếp tục toàn batch.
- Chưa có backoff tăng dần hoặc cooldown theo endpoint khi bị HTML block.
- Chưa có thống kê thời gian chính thức theo group trong JSON summary.
- `DETAIL_REQUEST_DELAY_MS` đang là delay sau request tải mới, chưa có jitter ngẫu nhiên.

## Đề xuất

Ưu tiên 1: thêm failure log và skip có kiểm soát.

- Trạng thái: đã triển khai ở mức log job.
- Mỗi lần chạy ghi log vào `src/data/log/detail-gzip-<timestamp>.log`.
- Mỗi record có `notifyNo`, `id`, `bidForm`, lỗi cuối, số attempt, thời gian.
- Sau `DETAIL_MAX_ATTEMPTS`, ghi failure rồi tiếp tục record sau thay vì dừng cả group.

Ưu tiên 2: thêm backoff/cooldown khi gặp HTML block.

- Trạng thái: đã triển khai cooldown theo từng group.
- Nếu response parse ra HTML (`<!DOCTYPE`), nghỉ 2-5 phút cho endpoint đó.
- Sau cooldown thì retry record.
- Nếu vẫn lỗi, ghi failure và đi tiếp.
- Cấu hình hiện tại:
  - `DETAIL_COOLDOWN_MS=180000`.
  - `DETAIL_COOLDOWN_EVERY_FAILURES=3`.

Ưu tiên 3: thêm thống kê tốc độ chuẩn.

- Trạng thái: đã triển khai trong log job.
- Ghi `startedAt`, `finishedAt`, `durationMs`, `fetched`, `skipped`, `failed` cho từng group.
- Khi đó lần sau có thể so sánh chính xác các cấu hình concurrency.

Ưu tiên 4: cấu hình khuyến nghị cho chạy thật.

An toàn:

```env
DETAIL_GROUP_PARALLELISM=3
DETAIL_CONCURRENCY_PER_GROUP=1
DETAIL_REQUEST_DELAY_MS=800
REQUEST_TIMEOUT_MS=60000
DETAIL_MAX_ATTEMPTS=12
DETAIL_FORCE_REFRESH=false
```

Nhanh hơn nhưng dễ bị chặn hơn:

```env
DETAIL_GROUP_PARALLELISM=3
DETAIL_CONCURRENCY_PER_GROUP=2
DETAIL_REQUEST_DELAY_MS=500
REQUEST_TIMEOUT_MS=60000
DETAIL_FORCE_REFRESH=false
```

Không khuyến nghị với nguồn hiện tại:

```env
DETAIL_GROUP_PARALLELISM=3
DETAIL_CONCURRENCY_PER_GROUP=5
DETAIL_REQUEST_DELAY_MS=0
```

Vì tổng 15 request đồng thời rất dễ làm endpoint trả HTML hoặc reset kết nối.

## Kết luận

Luồng hiện tại đã đủ chạy và đã tải đủ 10000 detail gzip. Với mục tiêu ổn định, cấu hình tốt nhất hiện tại là chạy 3 nhóm song song nhưng mỗi nhóm chỉ 1 request, có delay 800ms. Nếu muốn tối ưu tiếp, nên ưu tiên failure log, cooldown khi bị HTML block, và thống kê duration theo group trước khi tăng concurrency.
