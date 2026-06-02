# Báo cáo tác vụ: benchmark detail delay 150ms

## Mục tiêu

- Chạy lại luồng tải gzip sau khi web nhả chặn.
- Dùng cấu hình ổn định:
  - `DETAIL_REQUEST_DELAY_MS=150`
  - `DETAIL_CONCURRENCY_PER_GROUP=3`
- So sánh với mốc log cũ khoảng 20 phút.

## Đã thực hiện

- Kiểm tra không còn process `node` cũ.
- Chạy `npm run auth:token`: pass.
- Chạy `npm run scan:gzip:bulk`: pass.
- Chạy `npm run scan:gzip:details`: pass.

## Kết quả

- Bulk:
  - Log: `bulk-gzip-2026-06-01T13-00-47-374Z.log`
  - Thời gian: `0.380 phút`
  - Record: `10000`
- Detail:
  - Log: `detail-gzip-2026-06-01T13-01-22-810Z.log`
  - Thời gian: `20.209 phút`
  - Fetched: `10000/10000`
  - Failed: `0`
  - Skipped: `0`

## Nhóm detail

- `ttc-ldt`: `8081/8081`, `20.208 phút`.
- `ttc-vk-adb`: `6/6`, `0.016 phút`.
- `detail`: `1913/1913`, `4.784 phút`.

## Đánh giá

- Cấu hình `150ms/3` đã đưa tốc độ về gần mốc log cũ và không lỗi.
- Tổng bulk + detail khoảng `20.589 phút`.
- Nhanh hơn lần `300ms/3` trước đó khoảng một nửa thời gian.
