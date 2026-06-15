# Báo cáo tác vụ: bổ sung log RESULT cho toàn bộ luồng
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Mỗi luồng trong pipeline phải có log riêng trong `src/data/log/*.log`.
- Khi luồng chạy xong phải có dòng `RESULT` ghi kết quả cuối.
- Khi luồng lỗi phải có dòng `RESULT` trạng thái `failed` nếu lỗi xảy ra trong phạm vi job.
- Không ghi cookie đầy đủ vào log.

## Thay đổi chính

- `src/logging/jobLogFile.js`
  - Thêm level log `RESULT`.
  - Thêm `writeJobResult(logger, status, summary)`.
  - Thêm `errorSummary(error)` để chuẩn hóa lỗi trong log.
- `src/auth/getRuntimeToken.js`
  - Thêm `saveRuntimeToken()`.
  - `auth:token` giờ ghi log `auth-token-*.log`.
  - Log auth chỉ ghi endpoint origin/path, token length, cookie count; không ghi cookie đầy đủ.
- Các luồng scan:
  - `scan:gzip:bulk` ghi `RESULT success/failed`.
  - `scan:gzip:details` ghi `RESULT success/failed`.
  - `scan:gzip:hoso` ghi `RESULT success/failed`.
  - `scan:gzip:hoso:extract` ghi `RESULT success/failed`.
- Các luồng DB/preview/import:
  - `db:setup` ghi `RESULT success/failed`.
  - `db:preview:procurement` ghi `RESULT success/failed`.
  - `db:preview:contract-po` ghi `RESULT success/failed`.
  - `db:import:procurement-preview` ghi `RESULT success/failed`.
  - `db:import:contract-po` ghi `RESULT success/failed`.
- `README.md`
  - Thêm mục `Log Chạy Luồng`.
  - Ghi rõ tên file log theo từng lệnh và ý nghĩa dòng `RESULT`.
- `test/jobLogFile.test.js`
  - Thêm test cho `writeJobResult`.
  - Thêm test cho `errorSummary`.

## Hành vi sau khi cập nhật

- Mỗi lệnh pipeline tạo một file log riêng:
  - `auth-token-*.log`
  - `bulk-gzip-*.log`
  - `detail-gzip-*.log`
  - `contract-po-gzip-*.log`
  - `contract-po-extract-offline-*.log`
  - `db-preview-procurement-*.log`
  - `db-preview-contract-po-*.log`
  - `db-setup-*.log`
  - `db-import-procurement-preview-*.log`
  - `db-import-contract-po-*.log`
- Dòng `RESULT` trong log có dạng:

```text
[time] RESULT job result {"status":"success", ...summary}
[time] RESULT job result {"status":"failed", ...error}
```

- Summary success thường gồm:
  - `durationSeconds`
  - `durationMinutes`
  - file output hoặc manifest
  - số page/file/record đọc ghi
  - số dòng insert hoặc số lỗi tùy luồng

## Verification

- Đã chạy syntax check các file logging/job đã sửa:

```powershell
node --check src/logging/jobLogFile.js
node --check src/auth/getRuntimeToken.js
node --check src/scan/fetchBulkGzip.js
node --check src/scan/fetchDetailGzip.js
node --check src/scan/fetchHoSoGzip.js
node --check src/scan/extractHoSoGzip.js
node --check src/db/exportProcurementMappedPreview.js
node --check src/db/exportContractPoMappedPreview.js
node --check src/db/importProcurementPreviewGroup.js
node --check src/db/importContractPoRecords.js
node --check src/db/setupDatabase.js
node --check test/jobLogFile.test.js
```

- Đã chạy:

```powershell
npm test
```

- Kết quả:
  - `43/43` test pass.
  - Không có test fail.

## Rủi ro còn lại

- Chưa chạy live từng luồng crawl/import nên chưa có log runtime thực tế mới để so sánh tốc độ.
- Nếu process bị kill cứng từ bên ngoài thì JavaScript không có cơ hội ghi `RESULT failed`; các lỗi trong phạm vi job thì đã được ghi.
