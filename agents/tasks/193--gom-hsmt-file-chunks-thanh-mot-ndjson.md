# Gom HSMT file chunks thành một NDJSON

## Mục tiêu

Đổi danh sách chunk tải file HSMT từ nhiều file `chunk-xxxx.json` sang một file NDJSON tổng hợp để giảm số lượng file runtime, đồng bộ với hướng dữ liệu crawl/chunk dùng NDJSON.

## Thay đổi chính

- Thêm `OUTPUT_PATHS.hsmtFileChunkOutputFile`.
- Cập nhật `src/scan/downloadHsmtTechnicalFiles.js`:
  - Không ghi nhiều file `chunk-xxxx.json` nữa.
  - Ghi một file `src/data/json/05-hsmt/files/chunks/technical-requirement-file-chunks.ndjson`.
  - Mỗi dòng là một chunk gồm `chunkIndex`, `startIndex`, `endIndex`, `totalFiles`, `files`.
- Thêm runtime script `src/runtime/consolidateHsmtFileChunks.js`.
- Thêm script npm:
  - `data:consolidate:hsmt-file-chunks`.
  - `data:consolidate:hsmt-file-chunks:dry-run`.
- Cập nhật `README.md`, `microservices-pipeline-diagram.html`, và `src/microservices/pipelineTopology.js`.
- Thêm test cho chunk NDJSON và migration legacy chunk JSON.

## Dữ liệu runtime đã dọn

- Dry-run trước migrate phát hiện:
  - `39` file legacy `chunk-xxxx.json`.
  - Dự kiến tạo `39` dòng NDJSON.
- Đã chạy migrate thật:
  - Ghi `technical-requirement-file-chunks.ndjson`.
  - Xóa `39` file legacy `chunk-xxxx.json`.
- Kiểm tra sau migrate:
  - `technical-requirement-file-chunks.ndjson` có `39` dòng.
  - Còn `0` file `chunk-*.json`.
  - JSON còn lại trong `05-hsmt` chỉ là manifest metadata: `extract-manifest.json` và `technical-requirement-files-manifest.json`.

## File đã thay đổi

- `README.md`
- `microservices-pipeline-diagram.html`
- `package.json`
- `src/config/appConfig.js`
- `src/microservices/pipelineTopology.js`
- `src/scan/downloadHsmtTechnicalFiles.js`
- `src/runtime/consolidateHsmtFileChunks.js`
- `test/consolidateHsmtFileChunks.test.js`
- `test/downloadHsmtTechnicalFiles.test.js`
- `test/runtimeOutputPaths.test.js`

## Đã kiểm tra

- `npm test -- test/downloadHsmtTechnicalFiles.test.js test/consolidateHsmtFileChunks.test.js test/runtimeOutputPaths.test.js`: pass 8/8.
- `npm run data:consolidate:hsmt-file-chunks:dry-run`: pass, trước migrate thấy 39 file legacy.
- `npm run data:consolidate:hsmt-file-chunks`: pass, gom và xóa file legacy.
- `npm test`: pass 108/108.
- Dry-run sau migrate báo `skipped`, xác nhận không còn chunk legacy.

## Rủi ro còn lại

- Manifest vẫn là JSON vì đây là metadata job, không phải record crawl/chunk. Dữ liệu record HSMT raw/clean/extracted và danh sách chunk tải file đã dùng NDJSON.
- Script migrate thật sẽ xóa `chunk-xxxx.json`; cần dùng dry-run trước nếu muốn xem số lượng file sẽ bị ảnh hưởng.
