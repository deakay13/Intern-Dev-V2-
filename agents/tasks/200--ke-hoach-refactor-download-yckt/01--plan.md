# Kế hoạch refactor download YCKT/HSMT

## Mục tiêu

Refactor phần tải file `Yêu cầu kỹ thuật` của V2 để đạt các mục tiêu sau:

- Không tải mọi file chỉ vì tên có chữ "kỹ thuật".
- Chọn đúng file YCKT chính theo role và score giống hướng V1.
- Mỗi gói thầu ưu tiên tải một candidate tốt nhất, fail thì thử fallback.
- Hỗ trợ `.pdf`, `.doc`, `.docx`, `.xlsx`, `.zip`, `.rar`, `.7z`.
- Với archive, chỉ extract đúng PDF YCKT được chọn, không bung toàn bộ làm output chính.
- Tạo manifest đủ metadata để OCR đọc tiếp mà không phải hiểu logic download/archive.
- Giữ ranh giới kiến trúc: scan/download chỉ tạo artifact và metadata, DB mapping vẫn nằm ở `src/db/*`.

## Không làm trong phase này

- Chưa implement OCR.
- Chưa đổi schema DB.
- Chưa đưa RabbitMQ OCR worker vào Docker.
- Chưa xóa hẳn hành vi cũ nếu chưa có dry-run/pilot chứng minh.
- Chưa chạy live full pipeline 10.000 gói nếu chưa có bước pilot nhỏ thành công.

## Hiện trạng V2

File chính hiện tại: `src/scan/downloadHsmtTechnicalFiles.js`.

Hành vi hiện tại:

- Đọc `src/data/json/05-hsmt/extracted/detail.ndjson`.
- Đọc `src/data/json/05-hsmt/extracted/ttc-ldt.ndjson`.
- Duyệt đệ quy `formValue`.
- Tải mọi object có `fileName`, `fileId` và tên khớp biến thể kỹ thuật.
- Ghi:
  - `technical-requirement-files.ndjson`
  - `technical-requirement-files-manifest.json`
  - `technical-requirement-file-chunks.ndjson`
  - `files/download/{group}/...`

Vấn đề:

- Không hiểu role `fileTech`, `file`, `attachFiles`, `sharedFiles`, `filePaint`, `fileDesign*`.
- Không có scoring/fallback theo gói.
- Không có negative keyword.
- Không resolve filename thật bằng `HEAD`.
- Không validate PDF magic/hash.
- Không xử lý archive.
- Không tạo `selectedPdfPath` chuẩn cho OCR.

## Kiến trúc đích

```text
05-hsmt/extracted/*.ndjson
  -> selector/scoring
  -> yckt-file-candidates.ndjson
  -> remote info cache
  -> selected-source download
  -> archive list/extract nếu cần
  -> selected-pdf/pass-through manifest
  -> OCR phase đọc selected manifest
```

Output đề xuất:

```text
src/data/json/05-hsmt/files/yckt-file-candidates.ndjson
src/data/json/05-hsmt/files/yckt-file-selection-manifest.json
src/data/json/05-hsmt/files/yckt-remote-info-cache.json
src/data/json/05-hsmt/files/yckt-download-manifest.ndjson
src/data/json/05-hsmt/files/yckt-download-failures.ndjson
src/data/json/05-hsmt/files/yckt-download-skips.ndjson
src/data/json/05-hsmt/files/yckt-download-journal.ndjson
src/data/json/05-hsmt/files/selected-source/{group}/...
src/data/json/05-hsmt/files/selected-pdf/{group}/...
src/data/json/05-hsmt/files/tmp/...
```

## Quyết định thiết kế

Chọn cách triển khai theo hướng **offline script trước, service/queue sau**.

Lý do:

- Download/archive/OCR là vùng dễ phát sinh lỗi runtime và phụ thuộc tool hệ thống.
- Offline script dễ test bằng fixture, dry-run và pilot `--limit`.
- Có thể so sánh output mới với output cũ trước khi thay behavior chính.
- Giảm rủi ro làm hỏng pipeline streaming đang chạy.

Trade-off:

- Chưa có RabbitMQ scaling ngay.
- Cần thêm một bước chuyển tiếp trước khi tích hợp full vào scheduler.

## Phase 0 - Baseline và chế độ tương thích

Mục tiêu:

- Không thay đổi output chính ngay.
- Có số liệu so sánh trước/sau.

Việc cần làm:

- Thêm chế độ cấu hình:

```dotenv
HSMT_FILE_SELECTION_MODE=legacy
```

Giá trị đề xuất:

- `legacy`: giữ hành vi hiện tại.
- `primary-yckt`: selector mới, mỗi gói chọn candidate tốt nhất.
- `compare`: chạy cả selector cũ và mới, chỉ ghi report so sánh, không download.

Chạy baseline:

```powershell
npm run scan:gzip:hsmt:files -- --dry-run
```

Số liệu cần ghi:

- tổng file hiện tại;
- số file theo extension;
- số file theo group;
- số notifyNo có nhiều hơn một file;
- số file archive;
- số file tên có negative keyword nhưng vẫn bị chọn bởi logic cũ.

## Phase 1 - Selector/scoring thuần

Tạo module mới:

```text
src/scan/hsmtYcktFileSelector.js
```

Port có chọn lọc từ V1:

- role priority:
  - `fileTech`: 100
  - `file`: 80
  - `attachFiles`: 55
  - `sharedFiles`: 20
  - `filePaint`: 5
  - `fileDesign*`: 5
- positive keywords:
  - `chuong v`, `chuong 5`, `yckt`, `tckt`, `yeu cau ky thuat`, `yeu cau ve ky thuat`, `yc ky thuat`, `tieu chuan ky thuat`.
- negative keywords:
  - `ban ve`, `bv`, `thiet ke`, `cad`, `quyet dinh`, `du toan`, `tien do`, `de cuong`.
- classify:
  - `selected`
  - `ambiguous`
  - `quarantined`
  - `rejected`
- score candidate theo role + extension + positive signal - negative penalty.

Input:

- row từ `05-hsmt/extracted/*.ndjson`.
- `row.hsmt.bidoInvBiddingDTO[].formValue`.

Output candidate row:

```json
{
  "group": "detail",
  "notifyNo": "...",
  "dtoId": "...",
  "chapterCode": "P1",
  "formCode": "...",
  "fileId": "...",
  "fileName": "...",
  "declaredFileNames": [],
  "sourceRoles": ["fileTech"],
  "primarySourceRole": "fileTech",
  "candidateScore": 140,
  "candidateDecision": "candidate",
  "selectionStatus": "selected",
  "selectionConfidence": "high",
  "selectionReasons": ["positive:yckt", "role:fileTech"],
  "selectedNameForScoring": "..."
}
```

Test cần có:

- `fileTech` thắng `file`.
- negative keyword làm candidate bị skip/penalty.
- `filePaint`/`fileDesign` không tự động được chọn.
- `sharedFiles` chỉ là fallback.
- cùng `fileId` nhiều role thì merge role và giữ role cao nhất.
- generated filename vẫn tạo candidate nhưng cần remote info.

## Phase 2 - Grouping và fallback

Tạo hoặc bổ sung module:

```text
src/scan/hsmtYcktDownloadPlanner.js
```

Nhiệm vụ:

- Group candidate theo gói thầu.
- Key đề xuất:

```text
group|notifyNo|chapterCode
```

- Sort candidate theo score giảm dần.
- Tách:
  - direct candidate: có filename/extension rõ.
  - fallback/generated candidate: cần remote info.
- Mỗi group cố tải candidate đầu tiên; nếu fail, thử candidate tiếp theo.
- Khi một candidate thành công, ghi các candidate thấp hơn vào skip reason `skipped_lower_priority`.

Test cần có:

- một group có nhiều candidate chỉ chọn một.
- candidate đầu fail thì thử fallback.
- tất cả candidate thấp confidence thì group bị skip `no_download_candidate`.
- multiple high-confidence archive/PDF gây ambiguous nếu không chọn được rõ ràng.

## Phase 3 - Remote info cache

Tạo helper:

```text
src/scan/hsmtFileRemoteInfo.js
```

Nhiệm vụ:

- Dùng `HEAD` với `downloadUrl(fileId)`.
- Đọc:
  - `content-disposition`;
  - `content-length`;
  - `content-type`.
- Cập nhật:

```text
src/data/json/05-hsmt/files/yckt-remote-info-cache.json
```

Config:

```dotenv
HSMT_FILE_REMOTE_INFO_CACHE=true
HSMT_FILE_HEAD_TIMEOUT_MS=15000
```

Fallback:

- Nếu `HEAD` không được endpoint hỗ trợ, không fail toàn job.
- Chỉ GET khi candidate đủ score.
- Sau GET, dùng header `content-disposition` nếu có để cập nhật filename thật.

Test cần có:

- cache hit không gọi HEAD.
- HEAD 405/501 fallback hợp lý.
- content type `text/html` hoặc size `0` bị reject.
- filename URL-encoded decode được.

## Phase 4 - Stream download và validation

Cập nhật `src/scan/downloadHsmtTechnicalFiles.js` hoặc tách:

```text
src/scan/downloadSelectedHsmtYcktFiles.js
```

Nên giữ script public:

```text
npm run scan:gzip:hsmt:files
```

nhưng cho behavior điều khiển bằng config.

Download behavior:

- Stream vào `.part`.
- Tính SHA-256 trong lúc stream.
- Validate:
  - file không rỗng;
  - PDF phải bắt đầu `%PDF-`;
  - HTML disguised file bị fail;
  - response status retryable/non-retryable rõ.
- Atomic rename sau khi valid.
- Không download lại nếu output đã có và hash/size hợp lệ.
- Ghi journal append-only để resume.

Config:

```dotenv
HSMT_FILE_DOWNLOAD_CONCURRENCY=4
HSMT_FILE_DOWNLOAD_DELAY_MS=100
HSMT_FILE_DOWNLOAD_FORCE_REFRESH=false
HSMT_FILE_DOWNLOAD_RETRY_PRIORITY=true
HSMT_FILE_DOWNLOAD_CHECKPOINT_EVERY_GROUPS=25
```

Test cần có:

- existing valid output -> skip.
- invalid `.part` bị xóa.
- PDF invalid magic -> failure/retry.
- duplicate SHA-256 -> hardlink/copy reuse.
- retryable status/network error.
- non-retryable 404/403 ghi failure rõ.

## Phase 5 - Archive ZIP/RAR/7Z

Tạo module:

```text
src/scan/hsmtArchiveExtractor.js
```

Config:

```dotenv
HSMT_FILE_ARCHIVE_TOOL_PATH=7z
HSMT_FILE_ARCHIVE_EXTRACT_TIMEOUT_MS=120000
HSMT_FILE_KEEP_ARCHIVE=false
HSMT_FILE_KEEP_ARCHIVE_ON_FAILURE=true
```

Luồng archive:

```text
download archive -> tmp/archive
7z l -slt -> list entries
filter .pdf
select PDF bằng keyword classifier
7z e archive selected-entry -o tmp/extracted
validate PDF
copy selected PDF -> selected-pdf
delete tmp nếu success
```

Failure reason:

- `missing_7z`
- `archive_list_failed`
- `archive_extract_failed`
- `no_pdf_in_archive`
- `no_yckt_pdf_in_archive`
- `ambiguous_pdf_selection`
- `invalid_pdf_magic`

Test cần có:

- mock `execFile` cho `7z l -slt`.
- parse output `7z l -slt`.
- archive không PDF.
- archive nhiều PDF high-confidence -> ambiguous.
- archive một PDF YCKT -> extract đúng entry.
- thiếu 7z -> failure rõ.

## Phase 6 - OCR handoff

Download manifest phải đủ cho OCR:

```json
{
  "group": "detail",
  "notifyNo": "...",
  "fileId": "...",
  "fileExt": ".pdf",
  "sourceFilePath": "...",
  "selectedPdfPath": "...",
  "archiveEntry": "...",
  "sourceSha256": "...",
  "sourceSize": 12345,
  "selectionStatus": "selected",
  "selectionConfidence": "high",
  "selectionReasons": [],
  "downloadMethod": "downloaded"
}
```

OCR phase sau này chỉ đọc các row:

- `selectedPdfPath` có file tồn tại;
- `selectionStatus=selected`;
- `selectionConfidence=high`;
- extension PDF hoặc output đã được normalize về PDF.

DOC/DOCX/XLSX:

- ghi `contentValidationStatus=extension_bypass`;
- không gửi vào OCR PDF.

## Phase 7 - Docs, diagram, Docker

Cập nhật:

- `README.md`
- `.env.example`
- `microservices-pipeline-diagram.html`
- `src/microservices/pipelineTopology.js` nếu topo cần mô tả selected download.

Docker:

- Nếu file download service xử lý archive, image/service đó phải có 7-Zip.
- Nếu để archive extraction trong OCR worker, `hsmt-files-service` chỉ tải source và OCR worker chọn PDF. Cách này chậm chuyển OCR và làm worker OCR phức tạp hơn.

Khuyến nghị: archive extraction nằm trong file download step, OCR chỉ xử lý selected PDF.

## Verification strategy

Không dùng website thật trong unit test.

Lệnh mục tiêu:

```powershell
node --check src/scan/hsmtYcktFileSelector.js
node --check src/scan/hsmtArchiveExtractor.js
node --check src/scan/downloadHsmtTechnicalFiles.js
npm test
```

Pilot runtime sau khi unit test pass:

```powershell
npm run scan:gzip:hsmt:files -- --dry-run
npm run scan:gzip:hsmt:files -- --limit=100
```

Tiêu chí pilot:

- Không tải quá một primary file mỗi group nếu không cần fallback.
- Có số liệu skip lower-priority.
- Archive được xử lý qua temp và xóa sau success.
- Failure reason đủ rõ để retry/debug.
- Output có `selectedPdfPath` cho OCR.

## Acceptance criteria

- `HSMT_FILE_SELECTION_MODE=legacy` giữ được hành vi cũ.
- `HSMT_FILE_SELECTION_MODE=compare` tạo report so sánh không download.
- `HSMT_FILE_SELECTION_MODE=primary-yckt` chọn candidate theo role/score.
- File archive được xử lý bằng 7-Zip nếu có tool.
- Thiếu 7-Zip fail rõ, không crash mơ hồ.
- Manifest mới đủ dữ liệu cho OCR.
- Tests cho selector, remote info, stream download, archive đều pass.
- Báo cáo task ghi rõ quyết định, trade-off, rủi ro còn lại.

## Rủi ro

| Rủi ro | Giảm thiểu |
| --- | --- |
| `HEAD` không được endpoint hỗ trợ | Fallback GET chỉ sau khi score candidate đủ cao |
| Selector quá chặt làm bỏ sót file YCKT | Có `compare` mode và quarantine report |
| Selector quá rộng vẫn tải dư | Negative keyword + mỗi group chỉ chọn một primary candidate |
| Archive có nhiều PDF hợp lệ | Ghi `ambiguous_pdf_selection`, không chọn bừa |
| 7-Zip thiếu trong Docker/Windows PATH | Preflight và config `HSMT_FILE_ARCHIVE_TOOL_PATH` |
| Tốc độ download quá cao gây block | Pilot nhỏ, tăng concurrency từng nấc, giữ retry/cooldown |
| Thay đổi output làm OCR/import sau này khó đọc | Chuẩn hóa manifest ngay từ Phase 6 |

## Thứ tự khuyến nghị

1. Implement selector/scoring pure module và test.
2. Thêm compare dry-run để đo khác biệt với logic hiện tại.
3. Thêm remote info cache.
4. Thêm selected download với stream/hash/validation.
5. Thêm archive handling bằng 7-Zip.
6. Pilot `--limit=100`.
7. Cập nhật README/env/diagram.
8. Sau đó mới nối OCR.
