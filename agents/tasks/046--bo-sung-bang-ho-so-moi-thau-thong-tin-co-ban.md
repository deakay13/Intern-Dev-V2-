# Báo cáo tác vụ: bổ sung bảng HO_SO_MOI_THAU và THONG_TIN_CO_BAN

## Mục tiêu

- Bổ sung 2 bảng còn thiếu trong schema nghiệp vụ.
- Chạy setup để tạo bảng thật trong SQL Server.
- Không tạo foreign key.

## Thay đổi

- Cập nhật `src/db/procurementSchema.js`:
  - Thêm `HO_SO_MOI_THAU`.
  - Thêm `THONG_TIN_CO_BAN`.
- Cập nhật `README.md`.

## Kiểm chứng

- Đã chạy `npm test`: 11 test pass.
- Đã chạy `npm run db:setup`: pass.
- Đã query `INFORMATION_SCHEMA.TABLES`: thấy `HO_SO_MOI_THAU` và `THONG_TIN_CO_BAN`.

## Ghi chú

- Hai bảng mới chỉ là bảng skeleton.
- Chưa tạo quan hệ/foreign key theo yêu cầu.
