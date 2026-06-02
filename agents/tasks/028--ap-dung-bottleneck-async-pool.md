# Áp dụng Bottleneck cho async pool

## Mục tiêu

- Thay async pool tự viết bằng Bottleneck để quản lý concurrency/rate limit rõ hơn.
- Áp dụng cho toàn bộ nơi đang dùng `runWithConcurrency`.
- Với detail, dùng `DETAIL_REQUEST_DELAY_MS` như `minTime` của Bottleneck.

## Thay đổi đã thực hiện

- Cài dependency:
  - `bottleneck`.

- Cập nhật `src/scan/gzipSupport.js`:
  - Import `Bottleneck`.
  - Thay implementation của `runWithConcurrency`.
  - Vẫn giữ API cũ:
    - `runWithConcurrency(items, concurrency, worker)`.
  - Thêm optional options:
    - `runWithConcurrency(items, concurrency, worker, { minTime })`.

- Cập nhật `src/scan/fetchDetailGzip.js`:
  - Truyền `{ minTime: DETAIL_REQUEST_DELAY_MS }` vào `runWithConcurrency`.
  - Bỏ delay thủ công sau mỗi request detail.
  - Nhịp request giờ do Bottleneck quản lý.

- Cập nhật `README.md`:
  - Ghi rõ async pool dùng Bottleneck.
  - `DETAIL_REQUEST_DELAY_MS` là `minTime` trong từng nhóm detail.

## Phạm vi ảnh hưởng

- Bulk:
  - Vẫn dùng concurrency `CONCURRENCY`.
  - Không đặt `minTime`, nên chỉ giới hạn số request đồng thời.

- Detail:
  - Group song song vẫn dùng `DETAIL_GROUP_PARALLELISM`.
  - Request trong từng group dùng:
    - `DETAIL_CONCURRENCY_PER_GROUP`.
    - `DETAIL_REQUEST_DELAY_MS` làm `minTime`.

## Lưu ý cấu hình

- Cấu hình ổn định nên giữ:
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_REQUEST_DELAY_MS=300`.
- Các cấu hình thấp hơn delay hoặc cao hơn concurrency đã từng bị chặn sớm.

## Verification

- Cần chạy:
  - `node --check src/scan/gzipSupport.js`.
  - `node --check src/scan/fetchDetailGzip.js`.
  - `npm test`.
