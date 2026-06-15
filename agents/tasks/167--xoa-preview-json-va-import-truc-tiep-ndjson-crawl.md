# Task 167 - Xóa preview JSON và import trực tiếp từ NDJSON crawl

## Mục tiêu

Xóa tầng preview/mapped JSON không còn cần thiết để giảm dung lượng runtime và làm rõ luồng chính: crawl ghi NDJSON, DB layer đọc NDJSON crawl/raw và map cột cần trước khi insert.

## Thay đổi chính

- Xóa script tạo preview artifact:
  - `db:preview:procurement`
  - `db:preview:contract-po`
  - `db:import:procurement-preview`
- Xóa file exporter preview:
  - `src/db/exportProcurementMappedPreview.js`
  - `src/db/exportContractPoMappedPreview.js`
- Đổi importer procurement sang module rõ nghĩa:
  - từ `src/db/importProcurementPreviewGroup.js`
  - thành `src/db/importProcurementCrawlGroup.js`
- Đổi mapper nghiệp vụ sang tên không còn gắn với preview:
  - từ `src/db/procurementPreviewMapper.js`
  - thành `src/db/procurementDbMapper.js`
- Thêm `src/db/contractPoCrawlMapper.js` để giữ helper normalize raw Contract PO cho importer, không phụ thuộc exporter preview.
- Xóa cấu hình và runtime path không còn dùng:
  - `DB_IMPORT_PROCUREMENT_SOURCE`
  - `OUTPUT_PATHS.procurementMappedDir`
  - `OUTPUT_PATHS.detailCleanDir`
  - `06-procurement-mapped`
- Cập nhật `package.json`, `.env`, `.env.example`, `README.md`, `microservices-pipeline-diagram.html`, flow log context và topology để không còn nhắc preview JSON.

## Luồng sau khi dọn

```text
Luồng 1-5 crawl/gzip
-> ghi NDJSON crawl/raw
-> Luồng 5.1/5.2 xử lý HSMT/file nếu cần
-> Luồng 7 setup DB
-> Luồng 8 đọc trực tiếp NDJSON crawl/raw, map trong bộ nhớ và insert DB
```

## Kiểm tra

- `node --check src/db/importProcurementCrawlGroup.js`: pass.
- `node --check src/db/procurementDbMapper.js`: pass.
- `node --check src/db/procurementCrawlSource.js`: pass.
- `node --check src/db/contractPoCrawlMapper.js`: pass.
- `node --check src/db/importContractPoRecords.js`: pass.
- `node --check src/microservices/runScheduledPipeline.js`: pass.
- Test liên quan importer/mapper/scheduler/topology: pass `29/29`.
- `npm test`: pass `83/83`.

## Rủi ro còn lại

- Chưa chạy live DB import vì bước đó ghi dữ liệu thật vào SQL Server.
- Các biến `responsePreview` trong code scan vẫn được giữ vì đó là preview body lỗi HTTP, không liên quan preview JSON artifact.
