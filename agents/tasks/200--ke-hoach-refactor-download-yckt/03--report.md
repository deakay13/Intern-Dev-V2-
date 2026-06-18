# Báo cáo triển khai refactor download YCKT/HSMT

## Nội dung đã thay đổi

Đã triển khai refactor download YCKT/HSMT theo kế hoạch đã chốt, với `legacy` vẫn là chế độ mặc định để không phá luồng hiện tại.

- Thêm selector/scoring YCKT theo role và keyword từ V1:
  - ưu tiên `fileTech`, sau đó `file`, `attachFiles`, `sharedFiles`;
  - hạ hoặc loại file bản vẽ, thiết kế, quyết định, dự toán;
  - gom mỗi gói thầu thành một nhóm candidate và chọn primary/fallback.
- Thêm mode mới cho `scan:gzip:hsmt:files`:
  - `legacy`: giữ nguyên hành vi cũ;
  - `compare`: chạy legacy và sinh thêm diff selector mới;
  - `primary-yckt`: chỉ tải primary/fallback YCKT mới.
- Thêm downloader mới cho mode `primary-yckt`:
  - tải stream vào file tạm rồi rename;
  - tính SHA-256;
  - validate PDF magic;
  - ghi manifest/failure/skip/journal;
  - giữ source ở `selected-source`;
  - ghi PDF OCR-ready ở `selected-pdf`.
- Thêm xử lý archive `.zip`, `.rar`, `.7z` bằng 7-Zip:
  - list archive bằng `7z l -slt`;
  - chọn đúng PDF YCKT trong archive;
  - extract đúng entry đã chọn;
  - cleanup thư mục `tmp` sau xử lý.
- Thêm remote info cache cho file có tên sinh tự động hoặc thiếu extension.
- Sửa theo review sau triển khai:
  - thêm guard cho `maxAttempts`, `retryDelayMs`, timeout và concurrency trong downloader mới;
  - gom tham số xử lý candidate vào context object để giảm param plumbing;
  - giảm double I/O ở compare mode bằng cách tái dùng kết quả collect legacy;
  - thêm dependency injection cho mode routing để test orchestration không cần dữ liệu thật;
  - bổ sung test cho HEAD remote info cache, fallback candidate, missing 7-Zip, archive ambiguous và mode routing.
- Cập nhật README, `.env.example`, topology và test để phản ánh contract mới.

## File đã thay đổi

- `src/config/appConfig.js`
- `src/scan/downloadHsmtTechnicalFiles.js`
- `src/scan/hsmtYcktFileSelector.js`
- `src/scan/hsmtYcktDownloader.js`
- `src/scan/hsmtArchiveExtractor.js`
- `src/microservices/pipelineTopology.js`
- `.env.example`
- `README.md`
- `test/downloadHsmtTechnicalFiles.test.js`
- `test/runtimeOutputPaths.test.js`
- `test/microservicesTopology.test.js`
- `test/hsmtYcktFileSelector.test.js`
- `test/hsmtYcktDownloader.test.js`
- `test/hsmtArchiveExtractor.test.js`

## Output contract mới

Các artifact mới nằm dưới `src/data/json/05-hsmt/files/`:

- `selection/yckt-file-candidates.ndjson`
- `selection/yckt-file-selection-manifest.ndjson`
- `selection/yckt-file-compare.ndjson`
- `cache/yckt-remote-info-cache.json`
- `download/yckt-download-manifest.ndjson`
- `download/yckt-download-failures.ndjson`
- `download/yckt-download-skips.ndjson`
- `download/yckt-download-journal.ndjson`
- `selected-source/`
- `selected-pdf/`
- `tmp/`

## Quyết định kiến trúc

Chọn giữ `legacy` làm mặc định và đưa selector/downloader mới vào mode riêng.

Lý do:

- Có thể benchmark bằng `compare` trước khi đổi hành vi tải chính.
- Không phá các script và output legacy đang được pipeline khác tham chiếu.
- Archive và PDF validation được xử lý ở bước download, nên OCR sau này chỉ cần đọc `selectedPdfPath`.

Trade-off:

- Mode mới chưa được bật mặc định.
- Cần có dữ liệu HSMT extracted thật để benchmark độ chính xác selector.
- Khi gặp archive, môi trường chạy phải có 7-Zip theo `HSMT_FILE_ARCHIVE_TOOL_PATH`.

## Verification

Đã chạy:

- `node --check src/scan/hsmtYcktFileSelector.js`: pass.
- `node --check src/scan/hsmtArchiveExtractor.js`: pass.
- `node --check src/scan/hsmtYcktDownloader.js`: pass.
- `node --check src/scan/downloadHsmtTechnicalFiles.js`: pass.
- `node --check src/config/appConfig.js`: pass.
- `node --test test/hsmtYcktFileSelector.test.js`: pass.
- `node --test test/hsmtArchiveExtractor.test.js`: pass.
- `node --test test/hsmtYcktDownloader.test.js`: pass.
- `node --test test/downloadHsmtTechnicalFiles.test.js test/runtimeOutputPaths.test.js test/microservicesTopology.test.js`: pass.
- `npm test`: pass, 126/126 tests.

Đã thử chạy dry-run thực tế:

- `node src/scan/downloadHsmtTechnicalFiles.js --dry-run --mode=compare --limit=5`: bị chặn vì thiếu `src/data/json/05-hsmt/extracted/detail.ndjson`.
- `node src/scan/downloadHsmtTechnicalFiles.js --dry-run --mode=primary-yckt --limit=5`: bị chặn vì thiếu `src/data/json/05-hsmt/extracted/detail.ndjson`.

## Rủi ro còn lại

- Chưa benchmark được trên dữ liệu extracted thật trong workspace hiện tại.
- Chưa chạy live download pilot `--limit=100` vì thiếu input extracted và không gọi endpoint thật trong test.
- Selector mới có thể cần tinh chỉnh keyword sau khi so sánh `yckt-file-compare.ndjson` với dữ liệu thật.
- Nếu 7-Zip chưa có trong Windows/Docker, archive sẽ ghi failure `missing_7z` thay vì crash toàn job.
