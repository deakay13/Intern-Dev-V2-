# Điều chỉnh detail khi endpoint bị chặn

## Mục tiêu

- Theo dõi lần chạy detail sau khi xoá dữ liệu runtime và chạy lại 3 luồng.
- Dừng job detail khi thấy endpoint bị chặn/retry liên tục.
- Điều chỉnh cấu hình detail về mức an toàn hơn để tiếp tục chạy ổn định.

## Diễn biến

- Đã xoá runtime `.json` và `.gz` trước khi chạy.
- Đã chạy thành công luồng token:
  - Token mới được lưu vào `src/data/json/auth/runtime-token.json`.
- Đã chạy thành công luồng bulk gzip:
  - Tổng record: `10000`.
  - `ttc-ldt`: `8087`.
  - `detail`: `1909`.
  - `ttc-vk-adb`: `4`.
  - Log bulk: `src/data/log/bulk-gzip-2026-05-30T18-05-30-174Z.log`.
- Đã chạy luồng detail với cấu hình lúc đó:
  - `DETAIL_GROUP_PARALLELISM=3`.
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_REQUEST_DELAY_MS=200`.
  - `RETRY_DELAY_MS=5000`.
  - `DETAIL_COOLDOWN_MS=1`.

## Dấu hiệu bị chặn

- Log detail mới: `src/data/log/detail-gzip-2026-05-30T18-06-01-394Z.log`.
- Endpoint trả lỗi ngay sau khi bắt đầu:
  - `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`.
  - `socket hang up`.
  - `read ECONNRESET`.
  - `ETIMEDOUT`.
- Có retry liên tục ở cả nhóm `ttc-ldt` và `detail`.
- Kết luận: cấu hình vẫn quá gắt với endpoint ở thời điểm chạy.

## Thao tác đã thực hiện

- Đã dừng process detail đang chạy/retry liên tục.
- Cập nhật file `.env` về cấu hình an toàn hơn:
  - `RETRY_DELAY_MS=5000` thành `RETRY_DELAY_MS=30000`.
  - `DETAIL_FORCE_REFRESH=true` thành `DETAIL_FORCE_REFRESH=false`.
  - `DETAIL_REQUEST_DELAY_MS=200` thành `DETAIL_REQUEST_DELAY_MS=800`.
  - `DETAIL_CONCURRENCY_PER_GROUP=3` thành `DETAIL_CONCURRENCY_PER_GROUP=1`.
  - `DETAIL_COOLDOWN_MS=1` thành `DETAIL_COOLDOWN_MS=180000`.

## Cấu hình sau khi điều chỉnh

- `DETAIL_GROUP_PARALLELISM=3`.
- `DETAIL_CONCURRENCY_PER_GROUP=1`.
- `DETAIL_REQUEST_DELAY_MS=800`.
- `RETRY_DELAY_MS=30000`.
- `DETAIL_COOLDOWN_MS=180000`.
- `DETAIL_FORCE_REFRESH=false`.

## Lý do chọn cấu hình này

- Đây là cấu hình ưu tiên ổn định, đã từng chạy đủ `10000/10000` với `failed = 0`.
- Vẫn chạy 3 nhóm song song, nhưng mỗi nhóm chỉ gọi 1 request tại một thời điểm.
- Có delay bình thường `800ms` giữa các request detail.
- Có cooldown thật `180000ms` khi gặp lỗi mạng liên tiếp.
- `DETAIL_FORCE_REFRESH=false` giúp resume, không tải lại file detail `.gz` đã tải thành công.

## Rủi ro còn lại

- Tốc độ sẽ chậm hơn nhiều so với cấu hình ép tốc độ.
- Nếu endpoint vẫn đang chặn theo phiên/IP, vẫn có thể gặp retry/cooldown.
- Nếu cần benchmark tốc độ sau khi ổn định, nên tăng lại từng nấc nhỏ, ví dụ:
  - `DETAIL_CONCURRENCY_PER_GROUP=2`.
  - `DETAIL_REQUEST_DELAY_MS=500`.
  - Giữ cooldown thật thay vì `1ms`.

## Verification

- Đã đọc log detail để xác nhận lỗi chặn/retry.
- Đã dừng process detail đang chạy.
- Đã cập nhật `.env`.
- Không chạy `npm test` vì chỉ điều chỉnh cấu hình runtime và thao tác job.
