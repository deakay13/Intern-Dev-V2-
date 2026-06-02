# Xác nhận cấu hình detail phù hợp sau khi bị chặn

## Mục tiêu

- Kiểm tra lại `.env` sau khi luồng detail bị endpoint chặn ở các cấu hình tốc độ cao.
- Đảm bảo cấu hình hiện tại phù hợp để chạy lại ổn định từ đầu.

## Kết quả kiểm tra

- Cấu hình hiện tại trong `.env`:
  - `REQUEST_TIMEOUT_MS=60000`.
  - `RETRY_DELAY_MS=30000`.
  - `FORCE_REFRESH=true`.
  - `DETAIL_FORCE_REFRESH=false`.
  - `DETAIL_REQUEST_DELAY_MS=800`.
  - `DETAIL_GROUP_PARALLELISM=3`.
  - `DETAIL_CONCURRENCY_PER_GROUP=1`.
  - `DETAIL_MAX_ATTEMPTS=12`.
  - `DETAIL_COOLDOWN_MS=180000`.
  - `DETAIL_COOLDOWN_EVERY_FAILURES=3`.

## Đánh giá

- Đây là cấu hình phù hợp để chạy lại sau khi endpoint có dấu hiệu chặn:
  - Vẫn chạy 3 nhóm cùng lúc bằng `DETAIL_GROUP_PARALLELISM=3`.
  - Mỗi nhóm chỉ gọi 1 request tại một thời điểm bằng `DETAIL_CONCURRENCY_PER_GROUP=1`.
  - Có nghỉ `800ms` giữa các request detail trong từng nhóm.
  - Khi lỗi mạng liên tiếp, có cooldown thật `180000ms`, tương đương 3 phút.
  - Retry chậm hơn `30000ms`, tránh dồn request khi endpoint đang nghẽn.

## Lý do không chỉnh mạnh hơn

- Cấu hình `DETAIL_CONCURRENCY_PER_GROUP=3`, `DETAIL_REQUEST_DELAY_MS=200`, `DETAIL_COOLDOWN_MS=1` đã bị chặn sớm.
- Log có các lỗi:
  - `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`.
  - `ECONNRESET`.
  - `ETIMEDOUT`.
- Vì vậy cấu hình hiện tại ưu tiên chạy đủ dữ liệu trước, sau đó mới tối ưu tốc độ từng nấc nhỏ.

## Khuyến nghị chạy lại

- Chạy lại theo thứ tự:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
  - `pnpm run scan:gzip:details`.
- Nếu muốn chạy sạch từ đầu thì việc `DETAIL_FORCE_REFRESH=false` vẫn ổn vì dữ liệu `.gz/.json` đã được xoá sạch.
- Nếu trong lúc chạy bị ngắt giữa chừng, `DETAIL_FORCE_REFRESH=false` giúp resume, không tải lại file `.gz` đã tải thành công.

## Rủi ro còn lại

- Cấu hình này chậm hơn cấu hình ép tốc độ.
- Nếu endpoint vẫn đang chặn theo IP/phiên, vẫn có thể gặp retry hoặc cooldown.
- Sau khi chạy ổn định xong, nếu muốn tối ưu tốc độ nên thử tăng nhẹ:
  - `DETAIL_CONCURRENCY_PER_GROUP=2`.
  - `DETAIL_REQUEST_DELAY_MS=500`.
  - Giữ `DETAIL_COOLDOWN_MS=180000` hoặc giảm nhẹ xuống `60000`, không nên về `1`.

## Verification

- Đã kiểm tra trực tiếp `.env`.
- Không thay đổi code.
- Không chạy `npm test` vì không có thay đổi code.
