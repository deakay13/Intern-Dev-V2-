# Dừng thử detail 4x200ms

## Mục tiêu

- Thử cấu hình detail:
  - `DETAIL_CONCURRENCY_PER_GROUP=4`.
  - `DETAIL_REQUEST_DELAY_MS=200`.
- Đánh giá nhanh xem có bị endpoint chặn không.
- Dừng job khi có dấu hiệu retry/cooldown liên tục.

## Kết quả quan sát

- Bulk đã chạy xong:
  - Log: `src/data/log/bulk-gzip-2026-05-31T11-09-57-872Z.log`.
  - Records: `10000`.
  - Thời gian: `19.493 giây`.
  - Nhóm:
    - `ttc-ldt`: `8088`.
    - `detail`: `1908`.
    - `ttc-vk-adb`: `4`.

- Detail chạy với:
  - `concurrencyPerGroup=4`.
  - `requestDelayMs=200`.
  - Log: `src/data/log/detail-gzip-2026-05-31T11-12-52-023Z.log`.

## Dấu hiệu bị chặn

- Job bị lỗi sớm:
  - Có response HTML: `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`.
  - Có nhiều `ETIMEDOUT`.
  - Có cooldown ở cả nhóm `detail` và `ttc-ldt`.
- Sau vài phút chỉ tải được:
  - `ttc-ldt`: `36`.
  - `detail`: `40`.
  - `ttc-vk-adb`: `4`.
- Kết luận: `4x200ms` quá gắt và không phù hợp.

## Thao tác đã thực hiện

- Đã dừng process detail đang chạy.
- Đã trả `.env` về cấu hình ổn định:
  - `DETAIL_REQUEST_DELAY_MS=300`.
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.

## Kết luận

- Không nên dùng `DETAIL_CONCURRENCY_PER_GROUP=4` với `DETAIL_REQUEST_DELAY_MS=200`.
- Mức đang ổn định nhất vẫn là:
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_REQUEST_DELAY_MS=300`.

## Verification

- Đã kiểm tra process detail sau khi dừng.
- Không chạy `npm test` vì chỉ đổi lại cấu hình runtime và dừng job.
