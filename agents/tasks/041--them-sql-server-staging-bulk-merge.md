# Báo cáo tác vụ: thêm SQL Server staging, bulk insert và MERGE

## Mục tiêu

- Thêm luồng lưu raw detail vào SQL Server bằng `mssql`.
- Có lệnh tạo database/schema/table trước khi import.
- Import dùng staging table, bulk insert và `MERGE`.
- Giữ bước lọc/chuẩn hóa dữ liệu nằm sau raw import, không trộn vào scraper.

## Thay đổi chính

- Thêm dependency `mssql`.
- Thêm script:
  - `npm run db:setup`
  - `npm run db:import:details`
- Thêm cấu hình SQL Server trong `src/config/appConfig.js`, `.env` và `.env.example`.
- Thêm module DB mới trong `src/db/`:
  - `setupDatabase.js`: tạo database nếu chưa có, tạo schema và bảng.
  - `importDetailRecords.js`: đọc detail extracted, bulk insert vào staging, rồi `MERGE` vào bảng raw.
  - `detailRowMapper.js`: mapper thuần từ metadata/detail JSON sang row SQL raw.
  - `detailSchema.js`: khai báo SQL tạo bảng và câu `MERGE`.
  - `sqlServerPool.js`: cấu hình connection pool `mssql`.
  - `sqlIdentifiers.js`: validate và quote identifier SQL.
- Cập nhật README với thứ tự chạy đầy đủ và phần SQL Server Import.
- Thêm test cho mapper import detail.

## Bảng SQL Server

- `dbo.ImportRun`: ghi trạng thái từng lần import.
- `dbo.ThongTinThauDetailRawStaging`: staging table để bulk insert.
- `dbo.ThongTinThauDetailRaw`: bảng raw chính, lưu metadata khóa, hash và JSON detail gốc.

## Luồng chạy mới

```powershell
npm run db:setup
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run scan:gzip:extract
npm run db:import:details
```

## Kiểm chứng

- Đã chạy `node --check src/db/setupDatabase.js`: pass.
- Đã chạy `node --check src/db/importDetailRecords.js`: pass.
- Đã chạy `node --check src/db/detailSchema.js`: pass.
- Đã chạy `npm test`: 9 test pass.

## Chưa chạy live DB

- Chưa chạy `npm run db:setup` hoặc `npm run db:import:details` với SQL Server thật vì `.env` hiện chưa có `DB_USER` và `DB_PASSWORD`.
- Khi điền tài khoản SQL Server, chạy `db:setup` trước để tạo database/table rồi mới chạy import.

## Rủi ro còn lại

- Driver `mssql` hiện dùng SQL authentication. Nếu cần Windows Authentication thì phải bổ sung hướng riêng, thường cần driver/thiết lập khác.
- `recordKey` ưu tiên `id`, rồi `notifyId`, rồi `notifyNo`; nếu nguồn có duplicate trong cùng lần import thì `MERGE` chỉ lấy dòng đầu tiên theo `recordKey`.
- Bước lọc dữ liệu sau SQL raw chưa được triển khai trong tác vụ này.
