# Báo cáo tác vụ: xác nhận chỉ giữ PK, không có FK

## Mục tiêu

- Kiểm tra và xóa foreign key nếu còn tồn tại.
- Giữ primary key của các bảng.
- Chưa mapping dữ liệu vào database.

## Kết quả kiểm tra

- Query `sys.foreign_keys`: không có foreign key nào trong database.
- Vì không có FK nên không cần drop.
- Query `sys.key_constraints`: các primary key vẫn tồn tại trên các bảng nghiệp vụ và bảng import/raw.

## Ghi chú

- Schema hiện đúng trạng thái người dùng yêu cầu: chỉ có PK, chưa có FK.
- Chưa thực hiện mapping/import dữ liệu vào các bảng nghiệp vụ.
