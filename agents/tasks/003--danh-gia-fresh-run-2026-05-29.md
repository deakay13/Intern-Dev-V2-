# Đánh giá fresh run ngày 2026-05-29

## Trạng thái hoàn tất

- Đã xoá runtime `.json` và `.gz` cũ trong `src/data/json/`.
- Đã chạy lại đủ 3 luồng dữ liệu:
  - Luồng 1: lấy runtime token.
  - Luồng 2: bulk search gzip với `BID_CLOSE_DATE_TO=now`.
  - Luồng 3: detail gzip theo 3 nhóm API.
- Kết quả cuối:
  - Search page gzip: 200 file.
  - Filtered records: 10000 record.
  - Detail gzip: 10000 file.
  - Failed detail: 0.

## Luồng 1: auth token

- Lệnh:
  - `node src/auth/getRuntimeToken.js`
- Output:
  - `src/data/json/auth/runtime-token.json`
- Kết quả:
  - Token mới: đã lấy thành công.
  - Endpoint smart search mới đã được ghi vào runtime token file.
- Thời gian quan sát:
  - Khoảng 2.3 giây.

## Luồng 2: bulk search gzip

- Lệnh:
  - `node src/scan/fetchBulkGzip.js`
- Log:
  - `src/data/log/bulk-gzip-2026-05-29T02-06-47-985Z.log`
- Cấu hình chính:
  - `PAGE_START=0`
  - `PAGE_END=199`
  - `PAGE_SIZE=50`
  - `CONCURRENCY=10`
  - `FORCE_REFRESH=true`
  - `BID_CLOSE_DATE_TO=now`
- Kết quả:
  - Fetch 200/200 page gzip.
  - Ghi `src/data/json/filtered.json` với 10000 record.
  - Ghi 3 file nhóm API:
    - `src/data/json/by-bidform/ttc-ldt.json`: 8083 record.
    - `src/data/json/by-bidform/detail.json`: 1914 record.
    - `src/data/json/by-bidform/ttc-vk-adb.json`: 3 record.
- Thời gian:
  - `durationMs`: 40267.
  - `durationSeconds`: 40.267.
  - `durationMinutes`: 0.671.
- Tốc độ:
  - `pagesPerSecond`: 4.967.
  - `recordsPerSecond`: 248.342.

## Luồng 3: detail gzip

- Lệnh:
  - `node src/scan/fetchDetailGzip.js`
- Log:
  - `src/data/log/detail-gzip-2026-05-29T02-08-26-170Z.log`
- Cấu hình chính:
  - `DETAIL_GROUP_PARALLELISM=3`
  - `DETAIL_CONCURRENCY_PER_GROUP=1`
  - `DETAIL_REQUEST_DELAY_MS=800`
  - `REQUEST_TIMEOUT_MS=60000`
  - `RETRY_DELAY_MS=30000`
  - `DETAIL_MAX_ATTEMPTS=12`
  - `DETAIL_COOLDOWN_MS=180000`
  - `DETAIL_COOLDOWN_EVERY_FAILURES=3`
- Kết quả tổng:
  - Tổng records: 10000.
  - Fetched: 10000.
  - Skipped: 0.
  - Failed: 0.
- Thời gian tổng:
  - `durationMs`: 9175420.
  - `durationSeconds`: 9175.42.
  - `durationMinutes`: 152.924.
  - Tương đương khoảng 2 giờ 32 phút 55 giây.
- Tốc độ tổng:
  - `recordsPerSecond`: 1.09.
  - `fetchedPerSecond`: 1.09.

## Tốc độ từng nhóm detail

- Nhóm `ttc-vk-adb`:
  - Input: `ttc-vk-adb.json`.
  - API: `lcnt_tbmt_ttc_vk_adb`.
  - BidForm: `KHAC`.
  - Records: 3.
  - Fetched: 3.
  - Failed: 0.
  - Thời gian: 3.498 giây.
  - Tốc độ: 0.858 record/giây.

- Nhóm `detail`:
  - Input: `detail.json`.
  - API: `online-reoffer/detail`.
  - BidForm: `CGTTRG`.
  - Records: 1914.
  - Fetched: 1914.
  - Failed: 0.
  - Thời gian: 2154.232 giây.
  - Thời gian phút: 35.904 phút.
  - Tốc độ: 0.888 record/giây.

- Nhóm `ttc-ldt`:
  - Input: `ttc-ldt.json`.
  - API: `lcnt_tbmt_ttc_ldt`.
  - BidForm: `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN`.
  - Records: 8083.
  - Fetched: 8083.
  - Failed: 0.
  - Thời gian: 9175.4 giây.
  - Thời gian phút: 152.923 phút.
  - Tốc độ: 0.881 record/giây.

## Sự cố và retry

- Nhóm `ttc-ldt` có 1 retry HTTP 500:
  - Record: `IB2600134185`.
  - Attempt: 1.
  - Sau retry job vẫn tiếp tục.
- Nhóm `ttc-ldt` có 1 chuỗi lỗi network dẫn đến cooldown:
  - Record: `IB2600112884`.
  - Lỗi gồm timeout và `ECONNRESET`.
  - Sau 3 tín hiệu liên tiếp, group nghỉ cooldown 180 giây.
  - Sau cooldown, job tiếp tục và hoàn tất.
- Không có record failed sau `DETAIL_MAX_ATTEMPTS`.

## Đã tối ưu nhanh nhất chưa?

- Chưa phải nhanh nhất có thể.
- Đây là cấu hình ưu tiên ổn định:
  - 3 group chạy song song.
  - Mỗi group chỉ 1 request cùng lúc.
  - Có delay 800ms sau mỗi request tải mới.
  - Có cooldown khi web có dấu hiệu chặn/rớt.
- Cấu hình này giúp tải đủ 10000/10000 gzip với 0 failed, nhưng tốc độ detail chỉ khoảng 1.09 record/giây.
- Nút cổ chai chính là nhóm `ttc-ldt`:
  - `ttc-ldt` có 8083/10000 record.
  - `detail` xong sau 35.9 phút.
  - `ttc-ldt` kéo tổng thời gian lên 152.9 phút.

## Nếu mục tiêu là nhanh nhất có thể

- Có thể thử tăng `DETAIL_CONCURRENCY_PER_GROUP` cho nhóm lớn.
- Cấu hình thử nghiệm nhanh hơn nhưng vẫn tương đối kiểm soát:

```env
DETAIL_GROUP_PARALLELISM=3
DETAIL_CONCURRENCY_PER_GROUP=2
DETAIL_REQUEST_DELAY_MS=500
REQUEST_TIMEOUT_MS=60000
DETAIL_MAX_ATTEMPTS=12
DETAIL_COOLDOWN_MS=180000
DETAIL_COOLDOWN_EVERY_FAILURES=3
```

- Tổng request đồng thời tối đa khi đó là 6.
- Dự kiến có thể giảm thời gian detail, nhưng rủi ro tăng:
  - Web trả HTML thay vì JSON.
  - `ECONNRESET`.
  - Timeout.
  - Cooldown nhiều hơn.
- Không khuyến nghị tăng ngay lên `DETAIL_CONCURRENCY_PER_GROUP=5`, vì tổng 15 request đồng thời đã từng có dấu hiệu dễ bị chặn.

## Đánh giá kịch bản tăng concurrency theo nhóm

- Kịch bản bạn đề xuất:
  - `ttc-ldt`: 2 request cùng lúc.
  - `detail`: 2 request cùng lúc.
  - `ttc-vk-adb`: 1 request cùng lúc.
- Tổng request đồng thời tối đa lúc bắt đầu:
  - `2 + 2 + 1 = 5`.
- Nếu gọi là "concurrency 4" thì cần lưu ý:
  - Strict total concurrency 4 sẽ không đúng với cấu hình `2 + 2 + 1`.
  - Tuy nhiên `ttc-vk-adb` chỉ có 3 record và hoàn tất khoảng vài giây, nên sau đó tổng thực tế còn `2 + 2 = 4`.

### Ước lượng tốc độ

- Tốc độ fresh run hiện tại với mỗi group 1 request:
  - `ttc-ldt`: 8083 record trong 152.923 phút, khoảng 0.881 record/giây.
  - `detail`: 1914 record trong 35.904 phút, khoảng 0.888 record/giây.
  - `ttc-vk-adb`: 3 record trong 3.498 giây.
- Nếu tăng `ttc-ldt` và `detail` lên 2 request cùng lúc, tốc độ lý tưởng có thể gần gấp đôi:
  - `ttc-ldt`: khoảng 1.6-1.8 record/giây nếu web không chặn.
  - `detail`: khoảng 1.6-1.8 record/giây nếu web không chặn.
- Ước lượng thời gian lý tưởng:
  - `ttc-ldt`: khoảng 76-85 phút.
  - `detail`: khoảng 18-22 phút.
  - `ttc-vk-adb`: vài giây.
  - Tổng job vẫn bị chi phối bởi `ttc-ldt`, nên có thể khoảng 76-90 phút.

### Rủi ro

- Rủi ro chính là endpoint `lcnt_tbmt_ttc_ldt` bị chặn/rớt nhiều hơn.
- Fresh run an toàn đã có:
  - 1 retry HTTP 500.
  - 1 chuỗi timeout/`ECONNRESET` dẫn đến cooldown 180 giây.
- Khi tăng `ttc-ldt` lên 2 request, xác suất gặp HTML block, timeout hoặc `ECONNRESET` có thể tăng.
- Nếu cooldown xuất hiện nhiều, thời gian thực tế có thể không giảm đúng một nửa.

### Kết luận kịch bản

- Đây là kịch bản đáng thử nếu mục tiêu là tải nhanh hơn.
- Kỳ vọng hợp lý:
  - Giảm từ khoảng 152.9 phút xuống khoảng 80-90 phút.
- Không nên kỳ vọng chắc chắn còn 76 phút vì web có thể rate-limit.
- Nên chạy thử một lần fresh hoặc một batch riêng rồi so sánh log:
  - `durationMinutes`.
  - `failed`.
  - số lần `detail record retry`.
  - số lần `detail group cooldown`.

### Cấu hình cần hỗ trợ để chạy đúng kịch bản

- Code hiện tại mới có `DETAIL_CONCURRENCY_PER_GROUP`, áp dụng chung cho mọi group.
- Nếu set `DETAIL_CONCURRENCY_PER_GROUP=2` thì cả 3 group đều là 2, tức tổng tối đa ban đầu là 6.
- Để chạy đúng `ttc-ldt=2`, `detail=2`, `ttc-vk-adb=1`, nên thêm cấu hình per-group:

```env
DETAIL_GROUP_CONCURRENCY_TTC_LDT=2
DETAIL_GROUP_CONCURRENCY_DETAIL=2
DETAIL_GROUP_CONCURRENCY_TTC_VK_ADB=1
```

- Khi chưa có per-group config, cách gần đúng hiện tại là:

```env
DETAIL_GROUP_PARALLELISM=3
DETAIL_CONCURRENCY_PER_GROUP=2
DETAIL_REQUEST_DELAY_MS=500
```

- Cách gần đúng này sẽ cho `ttc-vk-adb` chạy 2 request cùng lúc, nhưng nhóm này chỉ có 3 record nên ảnh hưởng rất nhỏ.

## Đề xuất tối ưu tiếp theo

- Tách concurrency theo từng group thay vì dùng chung:
  - `ttc-ldt`: thử 2 request cùng lúc.
  - `detail`: giữ 1 hoặc 2 request cùng lúc.
  - `ttc-vk-adb`: giữ 1 vì chỉ có vài record.
- Thêm cấu hình dạng:

```env
DETAIL_GROUP_CONCURRENCY_TTC_LDT=2
DETAIL_GROUP_CONCURRENCY_DETAIL=1
DETAIL_GROUP_CONCURRENCY_TTC_VK_ADB=1
```

- Thêm thống kê rolling progress vào log chính mỗi 100 record:
  - Hiện progress chi tiết nằm ở `detail-run-current.out.log`.
  - Log chính chỉ ghi start/finish/retry/cooldown.
- Ghi thêm thống kê `contentEncoding` để biết chính xác bao nhiêu response server trả gzip trực tiếp và bao nhiêu response phải nén lại.

## Kiểm tra cơ chế gzip

- Code có gửi header:
  - `accept-encoding: gzip`
- Nghĩa là tool yêu cầu server trả gzip.
- Khi server trả header `content-encoding` có chứa `gzip`:
  - Tool lưu nguyên `response.buffer`.
  - Đây là gzip do endpoint trả về.
- Khi server không trả gzip:
  - Tool giải response ra JSON để validate.
  - Sau đó dùng `zlib.gzipSync(decodedBuffer)` để nén thành `.gz`.
  - Đây là gzip do tool tự nén lại.
- Hàm quyết định nằm ở `src/scan/gzipSupport.js`:

```js
export function toGzipBuffer(responseBuffer, decodedBuffer, contentEncoding = "") {
  return String(contentEncoding).toLowerCase().includes("gzip")
    ? responseBuffer
    : zlib.gzipSync(decodedBuffer);
}
```

- Kết luận:
  - Tool ưu tiên lưu gzip có sẵn từ endpoint.
  - Chỉ khi endpoint không trả gzip thì tool mới tự nén lại để vẫn lưu file `.gz`.
  - Hiện log chưa thống kê tổng số response gzip trực tiếp, nên chưa thể kết luận 100% file hôm nay đều là gzip gốc từ endpoint.

## Kết luận

- Dữ liệu hôm nay đã tải đủ:
  - 200 search page gzip.
  - 10000 filtered records.
  - 10000 detail gzip.
- Chất lượng chạy tốt:
  - Detail failed: 0.
  - Có retry/cooldown nhưng job tự phục hồi.
- Tốc độ hiện tại chưa phải tối đa:
  - Bulk nhanh, khoảng 40.267 giây.
  - Detail ổn định nhưng chậm, khoảng 152.924 phút.
- Nếu cần tải nhanh nhất có thể, bước tiếp theo nên là thử tăng riêng concurrency của `ttc-ldt` lên 2, giữ cooldown và log để so sánh bằng số liệu thật.
