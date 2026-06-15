# Báo cáo task 173 - Reset runtime data, drop database và build Docker

## Mục tiêu

- Xóa dữ liệu runtime gzip/json để chuẩn bị chạy lại từ đầu.
- Drop database hiện tại theo cấu hình `DB_DATABASE`.
- Build lại Docker image, chưa chạy container.

## Thao tác đã thực hiện

- Xóa toàn bộ nội dung trong `src/data/json`.
  - Đã resolve path trước khi xóa để đảm bảo chỉ xóa trong workspace.
  - Không xóa `src/data/log` để giữ lại log thao tác và lịch sử vận hành.
- Drop database `WareHouseV2`.
  - Kết nối qua database `master`.
  - Set database về `SINGLE_USER WITH ROLLBACK IMMEDIATE` trước khi drop để tránh lỗi còn connection.
- Build lại Docker bằng `npm run services:build`.
  - Image được build: `msc-pipeline-app:local`.

## Kiểm chứng

- `src/data/json` còn `0` item.
- `DB_ID('WareHouseV2')` trả về không tồn tại.
- Docker image `msc-pipeline-app:local` đã build lại thành công.

## Rủi ro còn lại

- Database đã bị drop hoàn toàn; lần chạy tiếp theo cần chạy lại `db:setup` trước khi import DB.
- Runtime token trong `src/data/json/01-auth` cũng đã bị xóa, nên lần chạy mới phải bắt đầu từ Luồng 1/auth.
