# Giảm detail concurrency xuống 3

## Mục tiêu

- Giảm tải luồng detail thêm một nấc sau khi endpoint có dấu hiệu bị chặn ở các mức concurrency cao.
- Giữ tốc độ tốt hơn cấu hình an toàn ban đầu, nhưng giảm burst request vào endpoint.

## Thay đổi đã thực hiện

- Cập nhật file `.env`:
  - `DETAIL_CONCURRENCY_PER_GROUP=5` thành `DETAIL_CONCURRENCY_PER_GROUP=3`.

## Cấu hình detail sau khi chỉnh

- `DETAIL_GROUP_PARALLELISM=3`.
- `DETAIL_CONCURRENCY_PER_GROUP=3`.
- `DETAIL_REQUEST_DELAY_MS=200`.
- `RETRY_DELAY_MS=5000`.
- `DETAIL_COOLDOWN_MS=1`.

## Ý nghĩa

- Trước đó:
  - `3 group * 5 request/group = 15` request detail cùng lúc theo lý thuyết.
- Sau khi chỉnh:
  - `3 group * 3 request/group = 9` request detail cùng lúc theo lý thuyết.
- Khi nhóm nhỏ `ttc-vk-adb` xong, tải chính thường còn:
  - `ttc-ldt`: tối đa 3 request cùng lúc.
  - `detail`: tối đa 3 request cùng lúc.
  - Tổng chính khoảng 6 request cùng lúc.

## Đánh giá

- Đây là mức hợp lý để thử nếu mục tiêu vẫn là tải nhanh nhưng tránh bị endpoint trả HTML lỗi hoặc reset kết nối quá sớm.
- Vẫn nhanh hơn cấu hình an toàn cũ vì:
  - Cũ: `DETAIL_CONCURRENCY_PER_GROUP=1`, `DETAIL_REQUEST_DELAY_MS=800`.
  - Mới: `DETAIL_CONCURRENCY_PER_GROUP=3`, `DETAIL_REQUEST_DELAY_MS=200`.

## Rủi ro còn lại

- `DETAIL_COOLDOWN_MS=1` vẫn gần như bỏ cooldown.
- Nếu endpoint vẫn bị chặn, nên tăng `DETAIL_REQUEST_DELAY_MS` lên `300` hoặc `500`, hoặc khôi phục cooldown ngắn như `30000`.

## Verification

- Đã kiểm tra cấu hình trước khi sửa.
- Đã cập nhật `.env`.
- Không chạy `npm test` vì chỉ thay đổi cấu hình runtime, không thay đổi code.
