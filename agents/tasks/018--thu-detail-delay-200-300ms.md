# Thử detail với delay 200ms rồi 300ms

## Mục tiêu

- Chạy lại 3 luồng dữ liệu sau khi xoá runtime `.json` và `.gz`.
- Thử cấu hình detail:
  - `DETAIL_REQUEST_DELAY_MS=200`.
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
- Nếu vẫn bị chặn thì tăng delay lên `300`, đợi 5 phút rồi chạy lại.
- Nếu `300` vẫn bị chặn thì mới tăng tiếp lên `500`.

## Luồng đã chạy

- Luồng 1: lấy token.
  - Lệnh: `pnpm run auth:token`.
  - Token runtime mới được lưu vào `src/data/json/auth/runtime-token.json`.

- Luồng 2: bulk gzip.
  - Lệnh: `pnpm run scan:gzip:bulk`.
  - Log: `src/data/log/bulk-gzip-2026-05-30T18-25-53-144Z.log`.
  - Kết quả:
    - Tổng record: `10000`.
    - `ttc-ldt`: `8087`.
    - `detail`: `1909`.
    - `ttc-vk-adb`: `4`.
  - Thời gian bulk: `19.107 giây`.

- Luồng 3: detail gzip.
  - Lần đầu thử với:
    - `DETAIL_REQUEST_DELAY_MS=200`.
    - `DETAIL_CONCURRENCY_PER_GROUP=3`.
    - `RETRY_DELAY_MS=30000`.
    - `DETAIL_COOLDOWN_MS=180000`.
  - Log: `src/data/log/detail-gzip-2026-05-30T18-26-34-535Z.log`.

## Kết quả với delay 200ms

- Endpoint vẫn bị chặn sớm.
- Dấu hiệu trong log:
  - `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`.
  - `socket hang up`.
  - `read ECONNRESET`.
  - `ETIMEDOUT`.
  - Có cooldown ở cả `detail` và `ttc-ldt`.
- Đã dừng job detail ở mức `200ms` để tránh retry/cooldown kéo dài.

## Điều chỉnh lên delay 300ms

- Cập nhật `.env`:
  - `DETAIL_REQUEST_DELAY_MS=200` thành `DETAIL_REQUEST_DELAY_MS=300`.
  - Giữ `DETAIL_CONCURRENCY_PER_GROUP=3`.
- Đợi đủ 5 phút trước khi chạy lại detail.
- Chạy lại detail với `DETAIL_FORCE_REFRESH=false` để resume các file `.gz` đã tải thành công.

## Kết quả với delay 300ms

- Log: `src/data/log/detail-gzip-2026-05-30T18-42-52-103Z.log`.
- Job hoàn tất sạch:
  - Tổng rows: `10000`.
  - Fetched: `7871`.
  - Skipped: `2129`.
  - Failed: `0`.
  - Thời gian: `1109.351 giây`, tương đương `18.489 phút`.
  - Tốc độ tổng: `9.014 record/giây`.
  - Tốc độ fetched: `7.095 fetched/giây`.

- Theo nhóm:
  - `ttc-vk-adb`:
    - Rows: `4`.
    - Fetched: `0`.
    - Skipped: `4`.
    - Failed: `0`.
    - Thời gian: `0.009 giây`.
  - `detail`:
    - Rows: `1909`.
    - Fetched: `562`.
    - Skipped: `1347`.
    - Failed: `0`.
    - Thời gian: `82.946 giây`, tương đương `1.382 phút`.
  - `ttc-ldt`:
    - Rows: `8087`.
    - Fetched: `7309`.
    - Skipped: `778`.
    - Failed: `0`.
    - Thời gian: `1109.333 giây`, tương đương `18.489 phút`.

## Số file sau khi hoàn tất

- `src/data/json/detail/gzip/ttc-ldt`: `8087` file `.gz`.
- `src/data/json/detail/gzip/detail`: `1909` file `.gz`.
- `src/data/json/detail/gzip/ttc-vk-adb`: `4` file `.gz`.
- Tổng detail gzip: `10000`.

## Cấu hình cuối cùng đang giữ

- `.env` hiện tại:
  - `DETAIL_FORCE_REFRESH=false`.
  - `DETAIL_REQUEST_DELAY_MS=300`.
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `RETRY_DELAY_MS=30000`.
  - `DETAIL_COOLDOWN_MS=180000`.

## Đánh giá

- `200ms` vẫn quá gắt ở thời điểm chạy, vì endpoint trả HTML lỗi và reset kết nối.
- `300ms` chạy ổn và hoàn tất `10000/10000`, `failed=0`.
- Không cần tăng lên `500ms` trong lần thử này.
- Mức phù hợp hiện tại là:
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_REQUEST_DELAY_MS=300`.
  - Giữ cooldown thật `180000ms`.

## Rủi ro còn lại

- Một phần dữ liệu ở lần `300ms` là `skipped` do đã tải thành công từ lần chạy `200ms` trước đó.
- Vì vậy thời gian `18.489 phút` không phải thời gian full fresh tuyệt đối cho toàn bộ `10000` request.
- Tuy nhiên kết quả đủ để kết luận `300ms` ổn định hơn `200ms` rõ rệt trong cùng phiên chạy.
- Nếu cần benchmark full fresh chính xác, nên xoá lại `.json/.gz` và chạy thẳng với cấu hình `300ms + concurrency 3`.

## Verification

- Đã kiểm tra log bulk và detail.
- Đã kiểm tra số file `.gz` theo từng group.
- Đã kiểm tra không còn process detail chạy sau khi job finished.
- Không chạy `npm test` vì chỉ điều chỉnh cấu hình runtime và chạy job dữ liệu, không thay đổi code.
