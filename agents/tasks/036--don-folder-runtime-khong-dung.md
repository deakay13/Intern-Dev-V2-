# Báo cáo task 036 - Dọn folder runtime không còn dùng

## Mục tiêu

- Kiểm tra các thư mục runtime sau khi bỏ bước extract riêng.
- Xóa folder không còn được code hoặc README sử dụng.
- Giữ lại các folder runtime đang là output hợp lệ của luồng V2.

## Thay đổi đã thực hiện

- Đã xóa folder cũ:

```text
src/data/json/detail/extracted/by-group
```

Folder này thuộc luồng extract cũ, không còn dùng vì hệ thống hiện ghi trực tiếp:

```text
src/data/json/detail/extracted/ttc-ldt.json
src/data/json/detail/extracted/ttc-vk-adb.json
src/data/json/detail/extracted/detail.json
src/data/json/detail/extracted/manifest.json
```

## Folder được giữ lại

- `src/data/json/auth`: nơi `auth:token` ghi `runtime-token.json`.
- `src/data/json/gzip`: nơi `scan:gzip:bulk` ghi page gzip.
- `src/data/json/by-bidform`: nơi bulk ghi 3 file input detail.
- `src/data/json/detail/gzip`: nơi detail ghi raw gzip theo group.
- `src/data/json/detail/extracted`: nơi detail ghi JSON đã giải nén theo group.
- `src/data/log`: nơi các job ghi log runtime.

Các folder này có thể đang rỗng sau khi dọn data, nhưng vẫn là path output hợp lệ và sẽ được dùng khi chạy lại job.

## Kiểm chứng

- Đã xác nhận `src/data/json/detail/extracted/by-group` không còn tồn tại.
- Đã rà lại source/docs với các từ khóa:
  - `by-group`
  - `detail-extract`
  - `scan:gzip:extract`
  - `extractDetailGzip`
- Không còn reference tới folder `by-group`.
- Đã chạy:

```powershell
npm test
```

- Kết quả:
  - 7 test pass.
  - 0 test fail.

## Rủi ro còn lại

- Không xóa các folder runtime đang được code dùng dù hiện rỗng, vì job sẽ ghi lại dữ liệu vào đó khi chạy.
- Không xóa file log cũ trong task này vì yêu cầu là dọn folder không còn dùng; log vẫn nằm trong folder runtime hợp lệ.
