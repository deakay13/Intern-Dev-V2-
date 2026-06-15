# Task 166 - Dùng NDJSON crawl làm nguồn chính để import DB
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

Giảm các file trung gian không cần thiết bằng cách để dữ liệu crawl dạng NDJSON là nguồn chính cho DB layer. Preview/mapped JSON chỉ còn là bước tùy chọn để xem trước, không còn là yêu cầu bắt buộc trong CronJob full pipeline.

## Thay đổi chính

- Thêm `src/db/procurementCrawlSource.js` để gom logic đọc dữ liệu crawl theo nhóm:
  - `02-smart-search/clean/detail-input/*.ndjson`
  - `03-detail/raw/*.ndjson`
  - `03-detail/contractor-result/raw/*.ndjson`
- Cập nhật `src/db/exportProcurementMappedPreview.js` để dùng chung nguồn đọc crawl, tránh trùng logic đọc file.
- Cập nhật `src/db/importProcurementPreviewGroup.js`:
  - mặc định import từ NDJSON crawl với `DB_IMPORT_PROCUREMENT_SOURCE=crawl`;
  - vẫn hỗ trợ nguồn `preview` nếu cần debug bằng `DB_IMPORT_PROCUREMENT_SOURCE=preview`;
  - giữ script cũ `db:import:procurement-preview` để tương thích.
- Cập nhật `src/db/importContractPoRecords.js`:
  - mặc định đọc `04-ho-so/detail/raw/contract-po-detail.raw.ndjson`;
  - normalize raw row trong DB layer trước khi insert;
  - vẫn cho phép truyền file clean cũ nếu cần.
- Cập nhật `src/microservices/runScheduledPipeline.js`:
  - CronJob mặc định bỏ `db:preview:procurement` và `db:preview:contract-po`;
  - pipeline full đi thẳng từ crawl/extract sang `db:setup`, `db:import:*`.
- Cập nhật `src/logging/flowLogContext.js` và `src/microservices/pipelineTopology.js` để Luồng 8 hiển thị đúng là import từ crawl NDJSON.
- Cập nhật `package.json` thêm alias `db:import:procurement`.
- Cập nhật `.env`, `.env.example`, `README.md`, `microservices-pipeline-diagram.html` để mô tả đúng mô hình NDJSON crawl là dữ liệu chính.
- Cập nhật `test/cronScheduler.test.js` để kiểm tra default CronJob không sinh preview artifact.

## Cấu hình mới

```env
DB_IMPORT_PROCUREMENT_SOURCE=crawl
SCHEDULED_PIPELINE_STEPS=streaming,hsmt:extract,hsmt:files,db:setup,db:import:procurement,db:import:contract-po
```

## Kết quả mong đợi

- CronJob full pipeline không còn tự sinh `06-procurement-mapped/*.json` nếu không chạy preview.
- DB import vẫn lấy đủ dữ liệu từ NDJSON crawl/raw và mapper chỉ chọn cột cần cho database.
- File preview/mapped JSON trở thành artifact tùy chọn, có thể xóa hoặc rebuild khi cần.

## Kiểm tra

- `node --check src/db/procurementCrawlSource.js`: pass.
- `node --check src/db/exportProcurementMappedPreview.js`: pass.
- `node --check src/db/importProcurementPreviewGroup.js`: pass.
- `node --check src/db/importContractPoRecords.js`: pass.
- `node --check src/microservices/runScheduledPipeline.js`: pass.
- `node --check src/logging/flowLogContext.js`: pass.
- `node --check src/microservices/pipelineTopology.js`: pass.
- `node --test test/importProcurementPreviewGroup.test.js test/importContractPoRecords.test.js test/cronScheduler.test.js`: pass.
- `npm test`: pass `83/83`.

## Rủi ro còn lại

- Chưa chạy live DB import vì thao tác đó có thể ghi dữ liệu thật vào SQL Server.
- Luồng scan vẫn có một số output clean NDJSON phục vụ audit/recovery; thay đổi này tập trung vào việc bỏ yêu cầu preview/mapped JSON lớn trước import DB.
