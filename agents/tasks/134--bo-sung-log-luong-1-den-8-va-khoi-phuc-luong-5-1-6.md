# Báo cáo bổ sung log Luồng 1-8 và khôi phục nhãn Luồng 5.1, Luồng 6
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Bổ sung metadata log thống nhất cho toàn bộ luồng vận hành từ Luồng 1 đến Luồng 8.
- Làm rõ Luồng 5.1 không bị mất: `scan:gzip:hsmt:extract`.
- Làm rõ Luồng 6 không bị mất: mapper preview JSON trước khi setup/import DB.
- Đồng bộ lại path mapper nghiệp vụ từ `05-procurement-mapped` sang `06-procurement-mapped` vì HSMT đã là Luồng 5.

## Thay đổi chính

- Thêm `src/logging/flowLogContext.js` để khai báo metadata chuẩn:
  - `flowNumber`
  - `flowName`
  - `script`
  - `command`
  - `phase`
- Cập nhật `src/logging/jobLogFile.js`:
  - `createJobLogFile(jobName, flowContext)` ghi dòng `flow log created`.
  - `writeJobResult` tự gắn `flow` vào dòng `RESULT`.
- Gắn metadata log cho các entrypoint:
  - Luồng 1: `auth:token`
  - Luồng 2: `scan:gzip:bulk`
  - Luồng 3: `scan:gzip:details`
  - Luồng 4: `scan:gzip:hoso`
  - Luồng 4.1: `scan:gzip:hoso:extract`
  - Luồng 5: `scan:gzip:hsmt`
  - Luồng 5.1: `scan:gzip:hsmt:extract`
  - Luồng 5.2: `scan:gzip:hsmt:files`
  - Luồng 6: `db:preview:procurement`, `db:preview:contract-po`
  - Luồng 7: `db:setup`
  - Luồng 8: `db:import:procurement-preview`, `db:import:contract-po`
- Đổi output mapper nghiệp vụ:
  - Từ `src/data/json/05-procurement-mapped`
  - Sang `src/data/json/06-procurement-mapped`
- Cập nhật `.env`, `.env.example`, `README.md`, `TONG_HOP_HE_THONG_VAN_HANH.md` để hiển thị lại Luồng 5.1, 5.2, 6, 7, 8 rõ ràng.

## File đã thay đổi

- `src/logging/flowLogContext.js`
- `src/logging/jobLogFile.js`
- `src/auth/getRuntimeToken.js`
- `src/scan/fetchBulkGzip.js`
- `src/scan/fetchDetailGzip.js`
- `src/scan/fetchHoSoGzip.js`
- `src/scan/extractHoSoGzip.js`
- `src/scan/fetchHsmtGzip.js`
- `src/scan/extractHsmtGzip.js`
- `src/scan/downloadHsmtTechnicalFiles.js`
- `src/db/exportProcurementMappedPreview.js`
- `src/db/exportContractPoMappedPreview.js`
- `src/db/setupDatabase.js`
- `src/db/importProcurementPreviewGroup.js`
- `src/db/importContractPoRecords.js`
- `src/config/appConfig.js`
- `test/jobLogFile.test.js`
- `test/runtimeOutputPaths.test.js`
- `.env`
- `.env.example`
- `README.md`
- `TONG_HOP_HE_THONG_VAN_HANH.md`

## Kiểm tra đã chạy

- `rg -n "createJobLogFile\\(" src`: tất cả entrypoint tạo job log đều có metadata luồng.
- `node --check src/logging/flowLogContext.js`: pass.
- `node --check src/logging/jobLogFile.js`: pass.
- `npm test`: pass 61/61 test.
- Tìm path cũ `05-procurement-mapped` trong code/test/README/tài liệu vận hành chính: không còn trong phần runtime hiện tại.

## Giải thích lỗi đánh số

- Luồng 5.1 không mất trong script, nhưng `.env` và một số phần log/tài liệu chưa ghi rõ nên nhìn như bị thiếu.
- Luồng 6 bị nhầm vì output mapper vẫn còn tên folder cũ `05-procurement-mapped`; đã đổi thành `06-procurement-mapped`.

## Rủi ro còn lại

- Nếu máy đang còn dữ liệu mapper cũ ở `src/data/json/05-procurement-mapped`, Luồng 8 sẽ không đọc folder đó nữa. Cần chạy lại Luồng 6 để tạo dữ liệu mới trong `src/data/json/06-procurement-mapped` trước khi import DB.
- Không chạy live crawl/import DB trong task này; thay đổi được xác minh bằng test và kiểm tra cấu trúc/log.
