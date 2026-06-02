# Giảm detail concurrency xuống 80% mức tối đa

## Mục tiêu

- Giảm tải luồng detail sau khi endpoint có dấu hiệu bị chặn ở cấu hình tối đa.
- Vẫn giữ tốc độ cao, nhưng hạ mức gọi song song xuống khoảng 80% để giảm khả năng bị trả HTML lỗi, reset kết nối hoặc timeout.

## Thay đổi đã thực hiện

- Cập nhật file `.env`:
  - `DETAIL_CONCURRENCY_PER_GROUP=10` thành `DETAIL_CONCURRENCY_PER_GROUP=8`.

## Cấu hình detail sau khi chỉnh

- `DETAIL_GROUP_PARALLELISM=3`.
- `DETAIL_CONCURRENCY_PER_GROUP=8`.
- `DETAIL_REQUEST_DELAY_MS=0`.
- `RETRY_DELAY_MS=5000`.
- `DETAIL_COOLDOWN_MS=1`.
- `DETAIL_FORCE_REFRESH=true`.

## Ý nghĩa

- Trước đó:
  - Tối đa lý thuyết khoảng `3 * 10 = 30` request detail cùng lúc.
- Sau khi giảm:
  - Tối đa lý thuyết khoảng `3 * 8 = 24` request detail cùng lúc.
- Đây là khoảng 80% của mức tối đa vừa thử.

## Rủi ro còn lại

- Cấu hình này vẫn khá gắt vì chưa có delay giữa request và gần như không cooldown.
- Nếu endpoint vẫn bị chặn, bước giảm tiếp theo nên là:
  - `DETAIL_CONCURRENCY_PER_GROUP=5`.
  - Hoặc giữ `8` nhưng thêm `DETAIL_REQUEST_DELAY_MS=100`.
- Cần chạy lại detail để có log thực tế trước khi kết luận mức 80% đã ổn.

## Verification

- Đã kiểm tra cấu hình trước khi sửa.
- Đã cập nhật `.env`.
- Không chạy `npm test` vì chỉ thay đổi cấu hình runtime, không thay đổi code.
