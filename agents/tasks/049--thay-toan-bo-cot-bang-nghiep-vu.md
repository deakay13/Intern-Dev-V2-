# Báo cáo tác vụ: thay toàn bộ cột bảng nghiệp vụ

## Mục tiêu

- Thay schema cột cho toàn bộ bảng nghiệp vụ theo danh sách người dùng cung cấp.
- Drop và tạo lại nhóm bảng nghiệp vụ trong SQL Server để DB thật khớp code.
- Không tạo foreign key.

## Thay đổi code

- Cập nhật `src/db/procurementSchema.js`.
- Cập nhật `test/procurementSchema.test.js`.

## Thao tác DB

- Đã drop nhóm bảng nghiệp vụ.
- Không drop:
  - `ImportRun`
  - `ThongTinThauDetailRaw`
  - `ThongTinThauDetailRawStaging`
- Đã chạy lại `npm run db:setup`.
- Database: `WareHouseV2`.
- Schema: `dbo`.

## Kiểm chứng

- Đã chạy `node --check src/db/procurementSchema.js`: pass.
- Đã chạy `npm test`: 12 test pass.
- Đã query `INFORMATION_SCHEMA.COLUMNS` để kiểm tra cột của toàn bộ bảng nghiệp vụ.

## Ghi chú

- Cột `TrongNuoc/NgoaiNuoc` được tạo bằng bracket SQL Server nên tên thật trong DB vẫn là `TrongNuoc/NgoaiNuoc`.
- Trường `giaDuThauSauHieuChinh` trong danh sách người dùng bị lặp 2 lần; DB chỉ tạo 1 cột để tránh lỗi trùng tên.
- Chưa tạo quan hệ/foreign key theo yêu cầu trước đó.
