# Thử detail 4x300ms bị chặn

## Mục tiêu

- Chạy lại từ đầu với cấu hình:
  - `DETAIL_CONCURRENCY_PER_GROUP=4`.
  - `DETAIL_REQUEST_DELAY_MS=300`.
- Kiểm tra mức này có ổn hơn `4x200ms` và có nhanh hơn `3x300ms` không.

## Luồng đã chạy

- Đã chạy:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
  - `pnpm run scan:gzip:details`.

## Kết quả bulk

- Log: `src/data/log/bulk-gzip-2026-05-31T11-20-55-481Z.log`.
- Records: `10000`.
- Thời gian: `20.477 giây`.
- Nhóm:
  - `ttc-ldt`: `8088`.
  - `detail`: `1908`.
  - `ttc-vk-adb`: `4`.

## Kết quả detail 4x300ms

- Log: `src/data/log/detail-gzip-2026-05-31T11-21-57-199Z.log`.
- Cấu hình trong log:
  - `concurrencyPerGroup=4`.
  - `requestDelayMs=300`.
  - `retryDelayMs=30000`.
  - `cooldownMs=180000`.
- Trong vài phút đầu đã có dấu hiệu bị chặn:
  - `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`.
  - Nhiều `ETIMEDOUT`.
  - Cooldown ở cả nhóm `detail` và `ttc-ldt`.
- Số file tải được trước khi dừng:
  - `ttc-ldt`: `40`.
  - `detail`: `44`.
  - `ttc-vk-adb`: `4`.

## Thao tác sau khi phát hiện chặn

- Đã dừng job detail đang chạy.
- Đã trả `.env` về cấu hình ổn định:
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_REQUEST_DELAY_MS=300`.

## Kết luận

- `4x300ms` vẫn quá gắt ở thời điểm test.
- Mức này tốt hơn `4x200ms` không đủ rõ vì vẫn bị chặn rất sớm.
- Cấu hình ổn định nên giữ là:
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_REQUEST_DELAY_MS=300`.

## Verification

- Đã kiểm tra log detail.
- Đã kiểm tra số file `.gz` partial.
- Đã dừng process detail.
- Không chạy extract vì detail chưa hoàn tất.
