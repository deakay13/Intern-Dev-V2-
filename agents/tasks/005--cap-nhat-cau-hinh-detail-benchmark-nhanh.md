# Cập nhật cấu hình detail benchmark nhanh

## Mục tiêu

- Điều chỉnh cấu hình detail để kiểm tra tốc độ tối đa khi tải gzip từ các endpoint detail.
- Bỏ khoảng nghỉ bình thường giữa các lần gọi endpoint.
- Tăng số request chạy song song bên trong mỗi nhóm detail.

## Thay đổi đã thực hiện

- Cập nhật file `.env`:
  - `DETAIL_REQUEST_DELAY_MS=800` thành `DETAIL_REQUEST_DELAY_MS=0`.
  - `DETAIL_CONCURRENCY_PER_GROUP=1` thành `DETAIL_CONCURRENCY_PER_GROUP=5`.

## Ý nghĩa cấu hình mới

- `DETAIL_REQUEST_DELAY_MS=0`:
  - Sau khi một request detail hoàn tất, worker có thể gọi request tiếp theo ngay.
  - Không còn nghỉ `800ms` giữa các request trong cùng group.

- `DETAIL_CONCURRENCY_PER_GROUP=5`:
  - Mỗi group detail có thể chạy tối đa `5` request cùng lúc.
  - Với `DETAIL_GROUP_PARALLELISM=3`, tổng số request detail cùng lúc có thể lên tới khoảng `15`.
  - Thực tế `ttc-vk-adb` có ít record nên phần lớn tải sẽ nằm ở `ttc-ldt` và `detail`.

## Rủi ro còn lại

- Cấu hình này ưu tiên tốc độ, không còn là cấu hình an toàn.
- Có thể nhanh hơn nếu endpoint chịu tải tốt.
- Có thể chậm hơn nếu endpoint phát sinh nhiều:
  - `ETIMEDOUT`.
  - `ECONNRESET`.
  - Retry.
  - Cooldown.
- Cần chạy fresh benchmark mới rồi so sánh lại log trước khi kết luận đây là cấu hình tối ưu.

## Kiểm tra

- Đã xác nhận giá trị cũ trong `.env` trước khi sửa.
- Chưa chạy lại job detail trong thay đổi này.
- Không chạy `npm test` vì chỉ thay đổi cấu hình runtime `.env`, không thay đổi code.
