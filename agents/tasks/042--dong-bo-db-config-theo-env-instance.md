# Báo cáo tác vụ: đồng bộ DB config theo `.env`

## Mục tiêu

- Cập nhật cấu hình SQL Server để khớp `.env` hiện tại.
- Hỗ trợ `DB_SERVER` dạng SQL Server instance, ví dụ `DogKon\DOGKON`.

## Thay đổi

- `src/config/appConfig.js`:
  - Thêm parser `DB_SERVER`.
  - Tách `rawServer`, `server`, `instanceName`.
- `src/db/sqlServerPool.js`:
  - Nếu có `instanceName`, truyền vào `options.instanceName`.
  - Nếu không có `instanceName`, mới dùng `DB_PORT`.
- `src/db/setupDatabase.js`:
  - Log thêm `rawServer` và `instanceName` để dễ kiểm tra kết nối.
- `README.md`:
  - Ghi rõ `DB_SERVER` có thể dùng dạng `host\instance`.
  - Ghi rõ `DB_PORT` chỉ dùng khi không có instance name.

## Kiểm chứng

- Đã chạy `node --check src/config/appConfig.js`: pass.
- Đã chạy `node --check src/db/sqlServerPool.js`: pass.
- Đã chạy `npm test`: 9 test pass.

## Lưu ý

- `.env` hiện dùng SQL authentication.
- Không ghi lại mật khẩu trong báo cáo.
