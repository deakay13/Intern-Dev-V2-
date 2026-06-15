# Thay schema nghiệp vụ theo `HeThongQuanLyDauThauV2.sql`

## Mục tiêu

- Thay toàn bộ bảng nghiệp vụ hiện tại bằng cấu trúc trong `D:\HeThongQuanLyDauThauV2.sql`.
- Không giữ tên database export gốc trong luồng chạy.
- Database đích lấy từ `DB_DATABASE` trong `.env`, hiện là `WareHouseV2`.

## Thay đổi đã thực hiện

- Thay `src/db/procurementSchema.js` bằng schema nghiệp vụ mới theo SQL:
  - 17 bảng nghiệp vụ.
  - Primary key.
  - Unique constraint.
  - 16 foreign key.
  - Các FK có `ON DELETE CASCADE` được giữ theo script SQL.
- Bỏ phần hard-code database trong SQL gốc:
  - Không đưa `CREATE DATABASE` gốc vào schema nghiệp vụ.
  - Không đưa `USE` database cố định vào schema nghiệp vụ.
  - Không đưa đường dẫn file `.mdf/.ldf` vào repo.
  - Database vẫn do `createDatabaseSql(DB_CONFIG.database)` tạo theo `.env`.
- Thêm `src/db/resetProcurementSchema.js`.
- Thêm script `npm run db:reset:procurement-schema`.
- Cập nhật test schema theo bảng/FK mới.
- Cập nhật README để mô tả lệnh reset và danh sách bảng nghiệp vụ mới.

## Các file thay đổi

- `src/db/procurementSchema.js`
- `src/db/resetProcurementSchema.js`
- `package.json`
- `test/procurementSchema.test.js`
- `README.md`

## Kết quả chạy trên DB thật

- Đã chạy `npm run db:reset:procurement-schema`.
- Database đích: `WareHouseV2`.
- Schema: `dbo`.
- Thời gian reset: khoảng 1.444 giây.
- Kết quả query metadata:
  - Tìm thấy đủ 17/17 bảng nghiệp vụ mới.
  - Tìm thấy 16 foreign key.
  - Không còn bảng nghiệp vụ legacy nào trong danh sách 18 bảng cũ.

## Kiểm tra đã chạy

- `npm test`
- Kết quả: 14/14 test pass.
- Query `sys.tables` và `sys.foreign_keys` sau khi reset DB.
- Query lại danh sách 18 bảng legacy cũ, kết quả còn lại: rỗng.

## Quyết định kiến trúc

- Chọn cách chuyển SQL thành module schema có cấu trúc thay vì chạy nguyên file SQL export.
- Lý do:
  - File SQL export chứa tên database cũ, đường dẫn file vật lý và tùy chọn database phụ thuộc máy.
  - Hệ thống hiện đã có `DB_CONFIG` và `mssql`, nên schema cần lấy database/schema từ `.env`.
  - Giữ boundary rõ: `procurementSchema.js` chỉ khai báo bảng nghiệp vụ; `resetProcurementSchema.js` mới là lệnh phá hủy có chủ đích.
- Trade-off:
  - Tên các unnamed constraint trong SQL gốc được đặt tên rõ để dễ quản lý/idempotent hơn.
  - Script reset chỉ reset bảng nghiệp vụ; bảng raw/import vẫn giữ để pipeline import không bị hỏng.

## Rủi ro còn lại

- Các bảng raw/import vẫn còn trong database vì pipeline đang dùng. Nếu cần DB chỉ còn đúng 17 bảng trong SQL ngoài, cần một lệnh reset mạnh hơn và phải cập nhật luồng import.
- Mapper nghiệp vụ chưa được viết lại theo schema mới, nên hiện mới là tạo bảng và liên kết, chưa import dữ liệu sạch vào 17 bảng này.
- Một số unique constraint trên cột nullable được giữ theo SQL gốc; khi mapping dữ liệu thật cần kiểm tra có gây conflict với nhiều dòng `NULL` không.
