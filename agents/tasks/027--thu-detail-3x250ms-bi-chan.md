# Thử detail 3x250ms bị chặn

## Mục tiêu

- Chuyển từ cấu hình `4x250ms` về `DETAIL_CONCURRENCY_PER_GROUP=3`.
- Giữ `DETAIL_REQUEST_DELAY_MS=250`.
- Chạy lại từ đầu để kiểm tra `3x250ms` có ổn hơn `3x200ms` nhưng nhanh hơn `3x300ms` không.

## Luồng đã chạy

- Đã chạy:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
  - `pnpm run scan:gzip:details`.

## Kết quả bulk

- Log: `src/data/log/bulk-gzip-2026-05-31T11-30-49-485Z.log`.
- Records: `10000`.
- Thời gian: `20.075 giây`.
- Nhóm:
  - `ttc-ldt`: `8088`.
  - `detail`: `1908`.
  - `ttc-vk-adb`: `4`.

## Kết quả detail 3x250ms

- Log: `src/data/log/detail-gzip-2026-05-31T11-31-47-174Z.log`.
- Cấu hình trong log:
  - `concurrencyPerGroup=3`.
  - `requestDelayMs=250`.
  - `retryDelayMs=30000`.
  - `cooldownMs=180000`.
- Bị chặn sớm trong vài phút đầu:
  - Có `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`.
  - Có nhiều `ETIMEDOUT`.
  - Có cooldown ở cả nhóm `detail` và `ttc-ldt`.
- Số file tải được trước khi dừng:
  - `ttc-ldt`: `45`.
  - `detail`: `50`.
  - `ttc-vk-adb`: `4`.

## Thao tác sau khi phát hiện chặn

- Đã dừng process detail.
- Đã trả `.env` về cấu hình ổn định:
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_REQUEST_DELAY_MS=300`.

## Kết luận

- `3x250ms` vẫn quá gắt ở thời điểm test.
- `3x200ms`, `3x250ms`, `4x200ms`, `4x300ms`, `5x300ms` đều đã có dấu hiệu bị chặn sớm.
- Mức ổn định đã chứng minh vẫn là:
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_REQUEST_DELAY_MS=300`.

## Verification

- Đã kiểm tra log detail.
- Đã kiểm tra số file `.gz` partial.
- Đã dừng process detail.
- Không chạy extract vì detail chưa hoàn tất.
