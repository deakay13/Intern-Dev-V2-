# Báo cáo tác vụ: bỏ foreign key khỏi schema nghiệp vụ

## Mục tiêu

- Chỉ tạo bảng nghiệp vụ theo sơ đồ.
- Không tạo mối liên hệ/foreign key ở thời điểm này.

## Thay đổi

- Cập nhật `src/db/procurementSchema.js`:
  - Xóa helper tạo foreign key.
  - Xóa toàn bộ `ALTER TABLE ... FOREIGN KEY`.
  - Giữ các cột id tham chiếu dạng cột thường để người dùng bổ sung quan hệ sau.
- Cập nhật `test/procurementSchema.test.js` để kiểm tra SQL không sinh `FOREIGN KEY` hoặc `ALTER TABLE`.
- Cập nhật `README.md`.
- Cập nhật báo cáo tác vụ trước để mô tả đúng trạng thái hiện tại.

## Kiểm chứng

- Đã chạy `node --check src/db/procurementSchema.js`: pass.
- Đã chạy `npm test`: 11 test pass.

## Ghi chú

- `db:setup` sau này vẫn tạo các bảng nghiệp vụ.
- Các bảng hiện chưa có foreign key.
