# Cấu hình tối đa để tải gzip về máy

## Mục tiêu

- Ưu tiên tốc độ tải gzip về máy cao nhất trong phạm vi cấu hình hiện có.
- Chấp nhận rủi ro tăng lỗi mạng, retry hoặc endpoint reset để benchmark tốc độ tối đa.
- Nếu phát sinh lỗi nhiều thì sẽ điều chỉnh lại sau theo log thực tế.

## Thay đổi đã thực hiện

- Cập nhật file `.env`:
  - `RETRY_DELAY_MS=30000` thành `RETRY_DELAY_MS=5000`.
  - `DETAIL_FORCE_REFRESH=false` thành `DETAIL_FORCE_REFRESH=true`.
  - `DETAIL_CONCURRENCY_PER_GROUP=5` thành `DETAIL_CONCURRENCY_PER_GROUP=10`.
  - `DETAIL_COOLDOWN_MS=180000` thành `DETAIL_COOLDOWN_MS=1`.

## Cấu hình tải gzip sau khi chỉnh

- Bulk:
  - `FORCE_REFRESH=true`: ép tải lại gzip bulk.
  - `CONCURRENCY=10`: bulk tải tối đa 10 page cùng lúc.

- Detail:
  - `DETAIL_FORCE_REFRESH=true`: ép tải lại detail gzip, không skip file cũ.
  - `DETAIL_GROUP_PARALLELISM=3`: chạy cả 3 nhóm cùng lúc.
  - `DETAIL_CONCURRENCY_PER_GROUP=10`: mỗi nhóm chạy tối đa 10 request cùng lúc.
  - `DETAIL_REQUEST_DELAY_MS=0`: không nghỉ giữa các request bình thường.
  - Tổng lý thuyết tối đa: khoảng 30 request detail cùng lúc.
  - Thực tế sau khi `ttc-vk-adb` xong, phần chính sẽ còn khoảng 20 request cùng lúc từ `ttc-ldt` và `detail`.

- Retry/cooldown:
  - `RETRY_DELAY_MS=5000`: khi lỗi thì retry sau 5 giây thay vì 30 giây.
  - `DETAIL_COOLDOWN_MS=1`: gần như bỏ cooldown khi gặp lỗi liên tiếp.

## Lưu ý kỹ thuật

- Không đặt `DETAIL_COOLDOWN_MS=0` vì code hiện tại đọc biến này bằng `toPositiveInt`.
- Nếu đặt `0`, giá trị sẽ bị xem là không hợp lệ và quay về mặc định `180000`.
- Vì vậy dùng `1ms` để đạt hiệu ứng gần như không cooldown.

## Rủi ro còn lại

- Cấu hình này không còn ưu tiên an toàn.
- Endpoint có thể trả nhiều lỗi hơn:
  - `ETIMEDOUT`.
  - `ECONNRESET`.
  - HTTP 429/500 nếu bị giới hạn hoặc quá tải.
- Nếu lỗi tăng quá nhiều, tổng thời gian có thể chậm hơn cấu hình an toàn dù concurrency cao hơn.
- Cần chạy lại job và so sánh log mới để biết đây có phải điểm tối ưu thực tế hay không.

## Kiểm tra

- Đã kiểm tra code cấu hình: `DETAIL_COOLDOWN_MS` không nhận `0`.
- Đã cập nhật `.env` theo hướng benchmark tốc độ tối đa.
- Chưa chạy lại job trong thay đổi này.
- Không chạy `npm test` vì chỉ thay đổi cấu hình runtime `.env`, không thay đổi code.
