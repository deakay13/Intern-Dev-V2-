# Chuẩn bị thử detail 4x300ms

## Mục tiêu

- Xoá runtime `.json` và `.gz` cũ.
- Chỉnh cấu hình detail sang:
  - `DETAIL_CONCURRENCY_PER_GROUP=4`.
  - `DETAIL_REQUEST_DELAY_MS=300`.

## Thao tác đã thực hiện

- Kiểm tra process scan/detail trước khi xoá:
  - Không có job scan/detail thật đang chạy.
- Đếm runtime trước khi xoá:
  - Tổng `.json` và `.gz`: `285`.
  - `.json`: `5`.
  - `.gz`: `280`.
- Xoá toàn bộ `.json` và `.gz` trong `src/data`.
- Kiểm tra sau xoá:
  - Còn lại `0` file `.json`/`.gz`.
- Cập nhật `.env`:
  - `DETAIL_CONCURRENCY_PER_GROUP=3` thành `DETAIL_CONCURRENCY_PER_GROUP=4`.
  - Giữ `DETAIL_REQUEST_DELAY_MS=300`.

## Cấu hình hiện tại

- `DETAIL_GROUP_PARALLELISM=3`.
- `DETAIL_CONCURRENCY_PER_GROUP=4`.
- `DETAIL_REQUEST_DELAY_MS=300`.

## Lưu ý

- Chưa chạy lại `auth`, `bulk`, `details`, `extract` trong thao tác này.
- Nếu chạy thử tiếp, cần theo dõi log detail sớm vì mức `4x200ms` đã bị chặn.
- Mức `4x300ms` có thể ổn hơn `4x200ms`, nhưng vẫn chưa được chứng minh ổn định bằng `3x300ms`.

## Verification

- Đã kiểm tra count file runtime sau khi xoá.
- Đã kiểm tra `.env` sau khi chỉnh.
- Không chạy `npm test` vì chỉ xoá runtime artifact và chỉnh cấu hình `.env`.
