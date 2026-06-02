# Giảm detail concurrency xuống 50% mức tối đa

## Mục tiêu

- Giảm tải luồng detail sau khi endpoint vẫn có dấu hiệu bị chặn ở cấu hình cao.
- Hạ concurrency xuống 50% của mức tối đa đã thử để kiểm tra điểm cân bằng giữa tốc độ và ổn định.

## Thay đổi đã thực hiện

- Cập nhật file `.env`:
  - `DETAIL_CONCURRENCY_PER_GROUP=8` thành `DETAIL_CONCURRENCY_PER_GROUP=5`.

## Cấu hình detail sau khi chỉnh

- `DETAIL_FORCE_REFRESH=true`.
- `DETAIL_REQUEST_DELAY_MS=0`.
- `DETAIL_GROUP_PARALLELISM=3`.
- `DETAIL_CONCURRENCY_PER_GROUP=5`.
- `RETRY_DELAY_MS=5000`.
- `DETAIL_COOLDOWN_MS=1`.

## Ý nghĩa

- Mức tối đa đã thử trước đó là `DETAIL_CONCURRENCY_PER_GROUP=10`.
- Cấu hình mới là `5`, tức 50% mức tối đa.
- Tổng lý thuyết tối đa:
  - Trước ở mức 80%: `3 * 8 = 24` request detail cùng lúc.
  - Hiện tại ở mức 50%: `3 * 5 = 15` request detail cùng lúc.
- Thực tế sau khi nhóm nhỏ `ttc-vk-adb` xong, tải chính thường còn khoảng `10` request cùng lúc từ `ttc-ldt` và `detail`.

## Rủi ro còn lại

- Cấu hình này vẫn chưa có delay giữa các request.
- Nếu endpoint vẫn trả HTML lỗi hoặc reset kết nối, bước tiếp theo nên thêm delay nhỏ:
  - `DETAIL_REQUEST_DELAY_MS=100`.
  - Hoặc `DETAIL_REQUEST_DELAY_MS=200`.
- Nếu cần resume thay vì tải lại toàn bộ, đổi `DETAIL_FORCE_REFRESH=false`.

## Verification

- Đã kiểm tra cấu hình trước khi sửa.
- Đã cập nhật `.env`.
- Không chạy `npm test` vì chỉ thay đổi cấu hình runtime, không thay đổi code.
