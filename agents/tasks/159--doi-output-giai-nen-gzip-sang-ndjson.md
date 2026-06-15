# Đổi output giải nén gzip sang NDJSON
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Yêu cầu

Giữ nguyên chức năng crawl và raw gzip, chỉ đổi cơ chế ghi dữ liệu sau khi giải nén gzip từ JSON array sang NDJSON.

## Quyết định

- Raw `.gz` giữ nguyên để audit/retry.
- Dữ liệu record sau giải nén/clean/extracted ghi thành `.ndjson`.
- Manifest, token, cấu hình, summary và output mapping dạng object vẫn giữ `.json`.
- Reader dùng `readRecordsFile()` để ưu tiên `.ndjson` mới và fallback `.json` cũ khi file NDJSON chưa có.

## Thay đổi chính

- Thêm helper NDJSON trong `src/scan/gzipSupport.js`:
  - `writeNdjson`
  - `readNdjsonFile`
  - `readRecordsFile`
  - `createNdjsonWriter`
  - `createOrderedNdjsonWriter`
  - fallback `.ndjson`/`.json`
- Đổi output record của Luồng 2:
  - `filtered.ndjson`
  - `detail-input/*.ndjson`
  - raw page `.ndjson`
- Đổi output record của Luồng 3.1:
  - `03-detail/raw/{group}.ndjson`
- Đổi output record của Luồng 3.2:
  - `03-detail/contractor-result/raw/{group}.ndjson`
- Đổi output record của Luồng 4/4.1:
  - `contract-po-list.raw.ndjson`
  - `contract-po-list.clean.ndjson`
  - `contract-po-detail.raw.ndjson`
  - `contract-po-detail.clean.ndjson`
- Đổi output record của Luồng 5/5.1:
  - `05-hsmt/raw/*.raw.ndjson`
  - `05-hsmt/clean/*.ndjson`
  - `05-hsmt/extracted/{group}.ndjson`
- Cập nhật Luồng 5.2, preview mapper, Contract PO importer và proxy probe để đọc NDJSON mới.
- Cập nhật topology, HTML diagram và test path sang `.ndjson`.

## File đã thay đổi

- `src/scan/gzipSupport.js`
- `src/config/appConfig.js`
- `src/scan/detailApiGroups.js`
- `src/scan/hsmtPayloadBuilder.js`
- `src/scan/fetchBulkGzip.js`
- `src/microservices/streamingBulkPublisher.js`
- `src/scan/fetchDetailGzip.js`
- `src/scan/detailContractorResultFetcher.js`
- `src/scan/fetchHoSoGzip.js`
- `src/scan/extractHoSoGzip.js`
- `src/scan/contractPoSource.js`
- `src/scan/fetchHsmtGzip.js`
- `src/scan/extractHsmtGzip.js`
- `src/scan/downloadHsmtTechnicalFiles.js`
- `src/db/exportProcurementMappedPreview.js`
- `src/db/exportContractPoMappedPreview.js`
- `src/db/importContractPoRecords.js`
- `src/microservices/probeProxyShareToken.js`
- `src/microservices/pipelineTopology.js`
- `microservices-pipeline-diagram.html`
- `test/runtimeOutputPaths.test.js`
- `test/ndjsonSupport.test.js`

## Kiểm tra

- Đã chạy `node --check` cho các module scan, microservices và DB đã chỉnh.
- Đã chạy `npm test`: pass `73/73`.
- Đã chạy `npm run microservices:topology`: pass.

## Rủi ro còn lại

- Các file JSON cũ trên disk không bị xoá. Reader đã fallback để đọc được trong giai đoạn chuyển đổi.
- Các lệnh hoặc công cụ ngoài repo nếu hard-code đuôi `.json` cần cập nhật sang `.ndjson`.
