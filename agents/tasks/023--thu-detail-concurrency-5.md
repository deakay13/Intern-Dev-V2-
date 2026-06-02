# Thử detail concurrency 5

## Mục tiêu

- Tăng `DETAIL_CONCURRENCY_PER_GROUP` từ `3` lên `5`.
- Xoá toàn bộ runtime `.json` và `.gz`.
- Chạy lại fresh `auth` và `bulk`.
- Chạy thử `detail` để kiểm tra mức concurrency `5` có bị endpoint chặn không.

## Cấu hình đã thử

- `.env` lúc chạy detail test:
  - `DETAIL_GROUP_PARALLELISM=3`.
  - `DETAIL_CONCURRENCY_PER_GROUP=5`.
  - `DETAIL_REQUEST_DELAY_MS=300`.
  - `RETRY_DELAY_MS=30000`.
  - `DETAIL_COOLDOWN_MS=180000`.

## Lệnh đã chạy

- Chỉnh `.env`:
  - `DETAIL_CONCURRENCY_PER_GROUP=3` thành `DETAIL_CONCURRENCY_PER_GROUP=5`.
- Xoá runtime:
  - Đã xoá `10209` file `.json` và `.gz` trong `src/data`.
- Chạy lại luồng đầu:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
- Chạy detail ở nền:
  - `pnpm run scan:gzip:details`.

## Kết quả bulk

- Log: `src/data/log/bulk-gzip-2026-05-31T10-53-12-641Z.log`.
- Records: `10000`.
- Thời gian: `20.463 giây`.
- Nhóm:
  - `ttc-ldt`: `8088`.
  - `detail`: `1908`.
  - `ttc-vk-adb`: `4`.

## Kết quả detail concurrency 5

- Log: `src/data/log/detail-gzip-2026-05-31T10-54-47-566Z.log`.
- Job bắt đầu với:
  - `concurrencyPerGroup=5`.
  - `requestDelayMs=300`.
- `ttc-vk-adb` xong nhanh:
  - Rows: `4`.
  - Fetched: `4`.
  - Failed: `0`.
- Sau đó endpoint bắt đầu có dấu hiệu bị chặn hoặc nghẽn.

## Dấu hiệu bị chặn

- Trong vài phút đầu có nhiều lỗi:
  - `UND_ERR_CONNECT_TIMEOUT`: `141`.
  - `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`: `19`.
  - `ETIMEDOUT`: `12`.
  - `ECONNRESET`: `1`.
- Có nhiều record bị ghi là failed do `UND_ERR_CONNECT_TIMEOUT` trước khi mapping lỗi được sửa.
- Kết luận: `DETAIL_CONCURRENCY_PER_GROUP=5` với `DETAIL_REQUEST_DELAY_MS=300` không ổn định ở thời điểm test.

## Thao tác sau khi phát hiện chặn

- Đã dừng process detail đang chạy để tránh failed hàng loạt.
- Đã trả `.env` về mức ổn định:
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
- Đã sửa `src/scan/gzipSupport.js`:
  - Map `UND_ERR_CONNECT_TIMEOUT` thành `ETIMEDOUT`.
  - Mục tiêu: timeout kết nối từ `undici` sẽ đi vào retry/cooldown giống timeout cũ, không bị coi là non-retryable ngay lập tức.

## Trạng thái runtime sau khi dừng

- Có file gzip partial đã tải trước khi dừng:
  - `ttc-ldt`: `294`.
  - `detail`: `290`.
  - `ttc-vk-adb`: `4`.
- Chưa chạy extract vì detail chưa hoàn tất.

## Verification

- Đã chạy `npm test`.
- Kết quả: `7/7` test pass.
- Đã kiểm tra `.env` cuối cùng:
  - `DETAIL_REQUEST_DELAY_MS=300`.
  - `DETAIL_GROUP_PARALLELISM=3`.
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.

## Kết luận

- `DETAIL_CONCURRENCY_PER_GROUP=5` bị chặn/nghẽn trong lần test này.
- Mức ổn định hiện tại vẫn nên giữ là:
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_REQUEST_DELAY_MS=300`.
- Nếu muốn thử lại concurrency cao hơn sau này, nên thử `4` trước thay vì nhảy lên `5`, và giữ mapping timeout `undici` vừa sửa.
