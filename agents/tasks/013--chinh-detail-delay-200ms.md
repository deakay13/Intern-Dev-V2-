# Chỉnh delay detail về 200ms

## Mục tiêu

- Thêm khoảng nghỉ hợp lý giữa các request detail khi `DETAIL_CONCURRENCY_PER_GROUP=5`.
- Giảm burst request vào endpoint sau khi các cấu hình cao hơn có dấu hiệu bị chặn hoặc trả HTML lỗi.
- Vẫn giữ tốc độ cao hơn cấu hình an toàn ban đầu.

## Thay đổi đã thực hiện

- Cập nhật file `.env`:
  - `DETAIL_REQUEST_DELAY_MS=0` thành `DETAIL_REQUEST_DELAY_MS=200`.

## Cấu hình detail sau khi chỉnh

- `DETAIL_GROUP_PARALLELISM=3`.
- `DETAIL_CONCURRENCY_PER_GROUP=5`.
- `DETAIL_REQUEST_DELAY_MS=200`.
- `RETRY_DELAY_MS=5000`.
- `DETAIL_COOLDOWN_MS=1`.

## Lý do chọn 200ms

- Với `DETAIL_CONCURRENCY_PER_GROUP=5`, nếu delay bằng `0` thì mỗi worker gọi request tiếp theo ngay khi request trước xong.
- `200ms` tạo một khoảng nghỉ nhỏ để giảm nhịp bắn liên tục vào endpoint.
- Mức này vẫn nhanh hơn nhiều so với cấu hình an toàn ban đầu `800ms`.
- Nếu vẫn bị chặn, bước tiếp theo nên tăng lên `300ms` hoặc `500ms`.

## Rủi ro còn lại

- `DETAIL_COOLDOWN_MS=1` vẫn gần như bỏ cooldown, nên nếu endpoint đang nghẽn thật sự thì retry có thể vẫn dồn nhanh.
- Nếu log tiếp tục có nhiều `Unexpected token '<'`, `ECONNRESET`, hoặc `ETIMEDOUT`, cần tăng delay hoặc khôi phục cooldown.

## Verification

- Đã kiểm tra cấu hình trước khi sửa.
- Đã cập nhật `.env`.
- Không chạy `npm test` vì chỉ thay đổi cấu hình runtime, không thay đổi code.
