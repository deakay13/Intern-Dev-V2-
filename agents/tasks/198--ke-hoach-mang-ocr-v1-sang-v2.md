# Kế hoạch mang OCR từ `D:\Intern-Dev` sang V2

## Câu trả lời ngắn

Có, OCR không thể chạy ngay trên dữ liệu scan/gzip thô. Về bản chất vẫn cần chuỗi:

```text
HSMT metadata -> extract fileId -> download file binary -> chọn/chuẩn hóa PDF -> OCR/classify -> ghi kết quả
```

Nhưng không nên bê nguyên luồng V1 `extract -> download -> OCR -> import` vào V2 theo dạng một job lớn. V2 đã có sẵn Luồng 5, 5.1 và 5.2:

- `scan:gzip:hsmt`: tải HSMT gzip.
- `scan:gzip:hsmt:extract`: giải nén HSMT gzip ra NDJSON, tạo dữ liệu `05-hsmt/extracted/*.ndjson`.
- `scan:gzip:hsmt:files`: đọc NDJSON đã extract, lọc file `Yêu cầu kỹ thuật` có `fileId`, tải file binary vào `05-hsmt/files/download`.

Phần cần mang từ V1 sang chủ yếu là OCR/classifier sau khi file đã tải xong.

## Trạng thái hiện tại của V2

V2 đã có các bước trước OCR:

| Bước | Script | Output chính | Vai trò với OCR |
| --- | --- | --- | --- |
| Luồng 2 | `npm run scan:gzip:bulk` hoặc streaming publisher | `src/data/json/02-smart-search/clean/filtered.ndjson` | Nguồn danh sách gói thầu |
| Luồng 3.1 | `scan:gzip:details` hoặc `stream:worker:detail` | `src/data/json/03-detail/raw/*.ndjson` | Bổ sung dữ liệu detail cho HSMT |
| Luồng 5 | `npm run scan:gzip:hsmt` hoặc `stream:worker:hsmt` | `src/data/json/05-hsmt/gzip/*`, `raw/*`, `clean/*` | Gọi endpoint HSMT |
| Luồng 5.1 | `npm run scan:gzip:hsmt:extract` | `src/data/json/05-hsmt/extracted/detail.ndjson`, `ttc-ldt.ndjson`, `ttc-vk-adb.ndjson` | Parse HSMT gzip để lấy `formValue` |
| Luồng 5.2 | `npm run scan:gzip:hsmt:files` | `technical-requirement-files.ndjson`, `technical-requirement-file-chunks.ndjson`, `files/download/*` | Tải file PDF/DOCX/RAR/ZIP theo `fileId` |

Bằng chứng chính:

- `package.json` đã có script `scan:gzip:hsmt`, `scan:gzip:hsmt:extract`, `scan:gzip:hsmt:files`.
- `README.md` mô tả Luồng 5/5.1/5.2 và các output dưới `src/data/json/05-hsmt`.
- `src/scan/downloadHsmtTechnicalFiles.js` đang đọc `05-hsmt/extracted/*.ndjson`, lọc file kỹ thuật trong `formValue`, ghi danh sách file và tải binary.
- `src/config/appConfig.js` đã có cấu hình download file HSMT: concurrency, delay, chunk size, output dir.

V2 hiện chưa có bước OCR:

- Chưa có script `scan:gzip:hsmt:ocr`.
- Chưa có config OCR trong `appConfig.js`.
- Chưa có Docker service/image chứa `ocrmypdf`, Tesseract, Ghostscript, tessdata.
- Chưa có queue OCR riêng trong RabbitMQ.

## Nên port phần nào từ V1

Nên port có chọn lọc:

| Từ V1 | Nên làm gì trong V2 | Lý do |
| --- | --- | --- |
| `src/scan/hsmt_yckt_ocr.js` | Port/adapt phần classifier, native fast-path, pass-through PDF có text, gọi `ocrmypdf`, ghi kết quả OCR | Đây là lõi OCR có giá trị nhất |
| `src/tools/inspect_pdf_text.py` | Port sang `src/tools/inspect_pdf_text.py` ở V2 | Dùng để inspect text/image theo page |
| `src/scan/pdfInspectClient.js` | Port nếu muốn dùng inspect daemon thay vì spawn Python từng file | Giảm overhead khi OCR nhiều file |
| `src/scan/hsmt_yckt_utils.js` | Chỉ port các helper cần cho extension, safe filename, archive/PDF selection | Không nên kéo theo toàn bộ logic YCKT cũ nếu V2 đã có metadata khác |
| `src/scan/hsmt_yckt_downloader.js` | Chỉ tham khảo phần chọn PDF từ archive/hash reuse nếu V2 cần OCR file `.zip/.rar/.7z` | V2 đã có downloader fileId, không cần port downloader nguồn |
| `src/scan/hsmt_yckt_download_ocr.js` | Không nên port nguyên trạng ở bước đầu | V2 nên tách download và OCR, vì download đã có Luồng 5.2 |

Không nên port nguyên V1 extractor/downloader vì V2 đã có `extractHsmtGzip.js` và `downloadHsmtTechnicalFiles.js`. Nếu port nguyên, sẽ tạo hai nguồn sự thật cho HSMT/fileId và làm lệch kiến trúc.

## Thứ tự triển khai đề xuất

### Phase 1 - OCR offline script trước, chưa RabbitMQ

Tạo script mới:

```text
npm run scan:gzip:hsmt:ocr
```

Script này đọc:

```text
src/data/json/05-hsmt/files/technical-requirement-files.ndjson
src/data/json/05-hsmt/files/download/{group}/*
```

Ghi:

```text
src/data/json/05-hsmt/ocr/hsmt-ocr-results.ndjson
src/data/json/05-hsmt/ocr/hsmt-ocr-failures.ndjson
src/data/json/05-hsmt/ocr/manifest.json
src/data/json/05-hsmt/ocr-pdf/{group}/{notifyNo}__...ocr.pdf
```

Hành vi tối thiểu:

- Nếu file là `.pdf`:
  - inspect text layer.
  - nếu đã có text đủ: pass-through/link/copy sang output OCR PDF hoặc ghi metadata `ocr_skipped_existing_text`.
  - nếu scan/mixed: gọi `ocrmypdf`.
- Nếu file là `.doc`, `.docx`, `.xlsx`:
  - không OCR; ghi status kiểu `skipped_office_document` hoặc `pass_through_document`.
- Nếu file là `.zip`, `.rar`, `.7z`:
  - giai đoạn đầu có thể ghi `pending_archive_extraction`.
  - sau đó mới port logic chọn PDF từ archive của V1 nếu cần.
- Ghi idempotency theo `fileId` + `sourceSha256`.
- Nếu output OCR đã tồn tại và hash khớp thì skip.

Lý do làm offline script trước:

- Ít rủi ro hơn RabbitMQ service.
- Dễ dùng dữ liệu runtime hiện có để test.
- Dễ giữ boundary: OCR chỉ đọc file đã download và ghi artifact, chưa đụng DB.

### Phase 2 - Thêm config và dependency preflight

Thêm vào `src/config/appConfig.js`:

```dotenv
HSMT_OCR_ENABLED=true
HSMT_OCR_CONCURRENCY=2
HSMT_OCR_JOBS=2
HSMT_OCR_LANGUAGES=vie
HSMT_OCR_EXTRA_PATHS=
HSMT_OCR_TESSDATA_PREFIX=
HSMT_OCR_NATIVE_FAST_PATH=true
HSMT_OCR_NATIVE_PDF_MIN_CHARS=200
HSMT_OCR_NATIVE_PDF_CHECK_PAGES=5
HSMT_OCR_SELECTED_FILE_RETENTION=ocr_completed_only
```

Preflight cần fail sớm nếu thiếu:

- `python`
- Python package inspect PDF cần dùng
- `ocrmypdf`
- `tesseract`
- `gswin64c` hoặc Ghostscript tương ứng
- tessdata tiếng Việt

V1 từng gặp lỗi OCR do thiếu Tesseract/Ghostscript trong PATH, nên V2 không nên để queue chạy rồi mới phát hiện hàng loạt `missing_ocr_dependency`.

### Phase 3 - Tích hợp vào pipeline full

Sau khi script offline ổn, thêm step mới vào `src/microservices/runScheduledPipeline.js`:

```text
hsmt:ocr -> npm run scan:gzip:hsmt:ocr
```

Thứ tự full pipeline nên là:

```text
streaming -> hsmt:extract -> hsmt:files -> hsmt:ocr -> db:setup -> db:import:* -> db:verify -> cleanup:gzip
```

Lưu ý: hiện `pipeline:streaming:local` đã gọi `scan:gzip:hsmt:extract` và `scan:gzip:hsmt:files` sau worker. Nếu thêm OCR, đặt ngay sau `hsmt:files`.

### Phase 4 - RabbitMQ OCR worker riêng

Sau khi offline script chạy ổn, mới nâng lên worker/service:

```text
hsmt-files-service -> publish hsmt-ocr-tasks -> ocr-worker-service
```

Gợi ý:

- Queue: `hsmt-ocr-tasks`.
- Routing key: `task.hsmt-ocr`.
- Prefetch mặc định: `1`.
- Docker service riêng: `ocr-worker-service`.
- Docker image OCR riêng, không nhồi toolchain OCR nặng vào worker HTTP nếu không cần.

Task OCR nên có ít nhất:

```json
{
  "fileId": "...",
  "notifyNo": "...",
  "group": "detail",
  "sourcePath": "...",
  "sourceSha256": "...",
  "fileName": "...",
  "extension": "pdf",
  "attempt": 1,
  "correlationId": "..."
}
```

Không nên chỉ truyền `{ filepath, fileId }` vì thiếu dữ liệu để resume, dedupe, audit và map ngược về gói thầu.

### Phase 5 - DB mapping nếu cần lưu OCR path

Nếu mục tiêu chỉ tạo searchable PDF artifact thì chưa cần đổi DB.

Nếu muốn DB biết file OCR mới, cần quyết định rõ:

- thêm cột `ocrPdfPath`, `ocrStatus`, `ocrProfile`, `sourceSha256` vào bảng HSMT hiện có; hoặc
- tạo bảng riêng như `HoSoMoiThauOcrFile`; hoặc
- chỉ cập nhật `FileTaiLieu`/metadata hiện có.

Theo boundary của repo, SQL mapping phải nằm ở `src/db/*`, không nhúng vào OCR/scan module.

## Trả lời câu hỏi: có cần extract trước, download rồi OCR không?

Cần, nhưng theo nghĩa của V2:

1. Nếu chưa có `filtered.ndjson` và detail raw:

```powershell
npm run pipeline:streaming:local
```

hoặc chạy full theo scheduler/pipeline.

2. Nếu đã có HSMT gzip nhưng chưa có extracted NDJSON:

```powershell
npm run scan:gzip:hsmt:extract
```

3. Nếu đã có extracted NDJSON nhưng chưa có file binary:

```powershell
npm run scan:gzip:hsmt:files -- --dry-run
npm run scan:gzip:hsmt:files
```

4. Sau khi implement OCR:

```powershell
npm run scan:gzip:hsmt:ocr
```

Không cần quét lại từ đầu nếu các artifact trước đó còn hợp lệ. Hãy bắt đầu từ bước thấp nhất còn thiếu:

| Dữ liệu đã có | Bước tiếp theo |
| --- | --- |
| Có `05-hsmt/files/download/*` và list file | Chạy OCR |
| Có `05-hsmt/extracted/*.ndjson`, chưa có file tải | Chạy `scan:gzip:hsmt:files` |
| Có `05-hsmt/gzip/*`, chưa có extracted | Chạy `scan:gzip:hsmt:extract` |
| Chưa có HSMT gzip | Chạy `scan:gzip:hsmt` hoặc streaming |
| Chưa có `filtered.ndjson`/detail source | Chạy Luồng 2/3 hoặc `pipeline:streaming:local` |

## Kiểm thử cần có

Không nên test OCR bằng website thật trong unit test. Nên port/adapt test từ V1 và dùng file fixture nhỏ:

- PDF native có text -> `ocr_skipped_existing_text`.
- PDF scan/mixed -> mock `ocrmypdf` hoặc dùng sample nhỏ nếu môi trường có tool.
- DOC/DOCX/XLSX -> skip/pass-through, không gọi OCR.
- Thiếu `ocrmypdf`/Tesseract/Ghostscript -> fail-fast rõ lý do.
- File trùng `sourceSha256` -> reuse output OCR.
- Output tồn tại -> skip idempotent.
- `technical-requirement-files.ndjson` có file không tồn tại -> ghi failure, không crash toàn job nếu cấu hình cho phép.

## Rủi ro chính

- OCR là CPU/RAM-bound; nếu để chạy cùng worker HTTP sẽ làm nghẽn crawl/detail.
- `ocrmypdf -j` nhân với `HSMT_OCR_CONCURRENCY` có thể ăn quá số core.
- File archive `.zip/.rar/.7z` cần 7-Zip và logic chọn PDF, V2 hiện mới tải file, chưa extract archive cho OCR.
- Docker image OCR sẽ nặng hơn đáng kể.
- Nếu ghi OCR path vào DB, cần migration/schema/test mapper riêng.

## Khuyến nghị thực hiện ngay

1. Không quét lại full pipeline nếu đã có dữ liệu HSMT/file download.
2. Kiểm tra runtime hiện có:
   - `src/data/json/05-hsmt/extracted/*.ndjson`
   - `src/data/json/05-hsmt/files/technical-requirement-files.ndjson`
   - `src/data/json/05-hsmt/files/download/*`
3. Tạo `scan:gzip:hsmt:ocr` offline trước, đọc file đã tải.
4. Port lõi OCR V1 có chọn lọc, không port nguyên downloader/extractor V1.
5. Sau khi script offline pass test và chạy pilot nhỏ, mới thêm OCR worker/service riêng.

## Verification

- Đã rà `package.json`, `README.md`, `src/config/appConfig.js`, `src/scan/extractHsmtGzip.js`, `src/scan/downloadHsmtTechnicalFiles.js` của V2.
- Đã rà các module OCR chính của V1: `hsmt_yckt_ocr.js`, `hsmt_yckt_download_ocr.js`, `runHsmtYcktJob.js`, `inspect_pdf_text.py`.
- Không chạy `npm test` vì nhiệm vụ hiện tại là phân tích/kế hoạch, chưa thay đổi code runtime.
