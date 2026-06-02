# Benchmark full fresh detail 300ms concurrency 3

## Mục tiêu

- Xoá sạch runtime `.json` và `.gz`.
- Chạy lại đủ 3 luồng từ đầu để đo tốc độ full fresh thật sự.
- Xác nhận cấu hình `DETAIL_REQUEST_DELAY_MS=300` và `DETAIL_CONCURRENCY_PER_GROUP=3` có nhanh hơn cấu hình cũ khoảng 6-7 lần hay không.

## Cấu hình benchmark

- `.env` lúc chạy:
  - `DETAIL_FORCE_REFRESH=false`.
  - `DETAIL_REQUEST_DELAY_MS=300`.
  - `DETAIL_GROUP_PARALLELISM=3`.
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `RETRY_DELAY_MS=30000`.
  - `DETAIL_COOLDOWN_MS=180000`.
- Dù `DETAIL_FORCE_REFRESH=false`, lần này vẫn là full fresh vì đã xoá sạch `.json` và `.gz` trước khi chạy.

## Dọn dữ liệu trước khi chạy

- Đã xoá runtime trong `src/data`:
  - Tổng file `.json` và `.gz`: `10205`.
  - File `.json`: `5`.
  - File `.gz`: `10200`.
- Không xoá file `.log`.

## Luồng 1: auth token

- Lệnh: `pnpm run auth:token`.
- Kết quả:
  - Lấy token thành công.
  - Lưu vào `src/data/json/auth/runtime-token.json`.

## Luồng 2: bulk gzip

- Lệnh: `pnpm run scan:gzip:bulk`.
- Log: `src/data/log/bulk-gzip-2026-05-30T19-27-10-300Z.log`.
- Kết quả:
  - Page: `200`.
  - Record: `10000`.
  - Thời gian: `19.188 giây`, tương đương `0.320 phút`.
  - Tốc độ: `521.159 record/giây`.
  - Chia nhóm:
    - `ttc-ldt`: `8087`.
    - `detail`: `1909`.
    - `ttc-vk-adb`: `4`.

## Luồng 3: detail gzip full fresh

- Lệnh: `pnpm run scan:gzip:details`.
- Log: `src/data/log/detail-gzip-2026-05-30T19-27-42-572Z.log`.
- Kết quả tổng:
  - Rows: `10000`.
  - Fetched: `10000`.
  - Skipped: `0`.
  - Failed: `0`.
  - Thời gian: `1203.353 giây`, tương đương `20.056 phút`.
  - Tốc độ: `8.310 record/giây`.

## Kết quả theo nhóm detail

- `ttc-vk-adb`:
  - Rows: `4`.
  - Fetched: `4`.
  - Skipped: `0`.
  - Failed: `0`.
  - Thời gian: `1.024 giây`.

- `detail`:
  - Rows: `1909`.
  - Fetched: `1909`.
  - Skipped: `0`.
  - Failed: `0`.
  - Thời gian: `269.634 giây`, tương đương `4.494 phút`.
  - Tốc độ: `7.080 record/giây`.

- `ttc-ldt`:
  - Rows: `8087`.
  - Fetched: `8087`.
  - Skipped: `0`.
  - Failed: `0`.
  - Thời gian: `1203.335 giây`, tương đương `20.056 phút`.
  - Tốc độ: `6.720 record/giây`.

## Số file sau khi chạy

- `src/data/json/detail/gzip/ttc-ldt`: `8087` file `.gz`.
- `src/data/json/detail/gzip/detail`: `1909` file `.gz`.
- `src/data/json/detail/gzip/ttc-vk-adb`: `4` file `.gz`.
- Tổng detail gzip: `10000`.

## So sánh với các log sạch cũ

- Cấu hình an toàn cũ, log `src/data/log/detail-gzip-2026-05-29T02-08-26-170Z.log`:
  - Thời gian detail: `152.924 phút`.
  - Kết quả: `10000/10000`, `failed=0`.
  - So với benchmark mới `20.056 phút`, benchmark mới nhanh hơn khoảng `7.62 lần`.

- Cấu hình an toàn cũ ở lần mạng xấu hơn, log `src/data/log/detail-gzip-2026-05-29T06-44-21-809Z.log`:
  - Thời gian detail: `179.992 phút`.
  - Kết quả: `10000/10000`, `failed=0`.
  - So với benchmark mới `20.056 phút`, benchmark mới nhanh hơn khoảng `8.97 lần`.

- Nếu tính cả bulk mới:
  - Bulk: `0.320 phút`.
  - Detail: `20.056 phút`.
  - Tổng bulk + detail: khoảng `20.376 phút`.
  - Phần auth rất nhỏ, không phải nút nghẽn.

## Đánh giá

- Cấu hình `DETAIL_REQUEST_DELAY_MS=300` và `DETAIL_CONCURRENCY_PER_GROUP=3` đã chạy full fresh thành công.
- Đây không còn là ước tính từ resume; lần này `skipped=0`, tức toàn bộ `10000` detail đều được tải mới.
- Kết quả xác nhận mục tiêu nhanh hơn 6-7 lần:
  - Nhanh hơn khoảng `7.62 lần` so với log sạch cũ `152.924 phút`.
  - Nhanh hơn khoảng `8.97 lần` so với log sạch cũ `179.992 phút`.
- Không cần tăng delay lên `500ms` trong benchmark này vì `300ms` chạy ổn, không failed.

## Rủi ro còn lại

- Endpoint có thể thay đổi trạng thái theo thời điểm, nên vẫn có thể bị chặn ở lần chạy khác.
- Nếu gặp `<!DOCTYPE`, `ECONNRESET`, hoặc `ETIMEDOUT` dày, giữ concurrency `3` và tăng delay lên `500ms` là bước an toàn tiếp theo.
- Không nên quay lại `200ms` làm mặc định vì lần trước đã bị chặn sớm.

## Verification

- Đã xoá runtime trước khi chạy.
- Đã chạy đủ `auth`, `bulk`, `detail`.
- Đã kiểm tra log detail finished.
- Đã kiểm tra số file `.gz` theo từng group.
- Đã kiểm tra không còn process detail chạy sau khi hoàn tất.
- Không chạy `npm test` vì chỉ chạy pipeline runtime và ghi report, không thay đổi code.
