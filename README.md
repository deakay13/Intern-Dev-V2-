# Intern-Dev

Node.js ESM pipeline cho dữ liệu mua sắm công. Luồng vận hành chính lấy danh sách gói thầu **CNTTT** qua smart search, lấy detail theo snapshot, ghi JSON trung gian, clean dữ liệu và import vào SQL Server.

## Luồng Chính

`npm run job` không ghi DB ở bước search/detail raw. DB chỉ được ghi sau khi dữ liệu đã clean:

```text
harvestTokens()
-> scraperScanV2()
-> ghi src/data/json/scraperdata.json
-> extractDetailRecords()
-> ghi src/data/final_detail_data.json
-> build src/data/clean_data.json
-> import clean DB
-> ghi src/data/json/last-run-summary.json
-> flush logs
```

Các bảng clean chính:

- `dbo.ThongTinGoiThau`
- `dbo.LoThau`
- `dbo.NhaThauTrungThau`
- `dbo.GiaTrungThauHangHoa`
- `dbo.Logs`

Luồng chính không cập nhật `dbo.ThongTinThau` và không ghi raw detail vào `dbo.ThongTinThauDetail`.

## Schema Clean

Clean schema hiện dùng quan hệ trực tiếp, không dùng `idThongBao` làm khóa trung gian:

```text
ThongTinGoiThau.id
  -> NhaThauTrungThau.goiThauId
  -> GiaTrungThauHangHoa.nhaThauId

ThongTinGoiThau.maTbmt
  -> LoThau.maTbmt
```

Lưu ý:

- `NhaThauTrungThau.goiThauId` trỏ về `ThongTinGoiThau.id`.
- `GiaTrungThauHangHoa.id` là scoped hash theo gói thầu, nhà thầu, phần/lô, raw item id và vị trí dòng. Không dùng trực tiếp `item.id` từ nguồn vì ID nguồn có thể trùng giữa nhiều gói/nhà thầu.
- Importer dedupe child rows theo primary key trước khi insert và xóa dữ liệu child cũ theo khóa phù hợp trước khi ghi lại.

## Lệnh Chạy

| Lệnh | Mục đích |
| --- | --- |
| `npm run job` | Đăng ký cron theo `CRON_SCHEDULE`. Mặc định 30 phút/lần. |
| `npm run job:pipeline` | Chạy một lần full flow: harvest -> scan CNTTT -> detail -> clean JSON -> import DB. |
| `npm run job:detail` | Legacy/debug: chạy detail từ snapshot hiện có, build clean JSON và import DB. |
| `npm run job:detail:extract` | Legacy/debug: chỉ lấy detail và ghi `final_detail_data.json`. |
| `npm run scraper:clean` | Chỉ đọc `final_detail_data.json` và ghi `clean_data.json`, không ghi DB. |
| `npm run job:clean` | Chỉ import `clean_data.json` vào 4 bảng clean. |
| `npm run job:data:status` | Kiểm tra runtime files và DB counts ở chế độ read-only. |
| `npm run job:hsmt:yckt` | Chạy full pipeline Chương V/YCKT: extract -> download -> OCR -> import metadata. |
| `npm run job:hsmt:yckt:extract` | Lấy metadata Chương V/YCKT từ HSMT endpoint. |
| `npm run job:hsmt:yckt:download` | Tải file YCKT đã chọn và chuẩn hóa PDF đầu vào. |
| `npm run job:hsmt:yckt:ocr` | Chạy OCR, tạo searchable PDF và text sidecar. |
| `npm run job:hsmt:yckt:import` | Import metadata/path/hash YCKT vào DB. |
| `npm test` | Chạy toàn bộ test suite. |

Chạy full flow một lần:

```powershell
npm run job:pipeline
```

Chạy từng bước detail/clean:

```powershell
npm run job:detail:extract
npm run scraper:clean
npm run job:clean
```

## HSMT Chương V / YCKT

Pipeline YCKT là luồng riêng, không nằm trong cron chính. Nguồn input là snapshot CNTTT trong `src/data/json/scraperdata.json`.

Luồng:

```text
scraperdata.json
-> HSMT extract: lấy chapterCode=P2 và template pcode=P2
-> chọn file theo role: fileTech -> file -> attachFiles -> sharedFiles
-> download PDF hoặc archive chứa PDF
-> OCR/text sidecar
-> import metadata/path/hash vào dbo.HsmtYeuCauKyThuat
```

Downloader hiện không tải blind toàn bộ `sharedFiles`. Metadata giữ:

- `sourceRoles`
- `primarySourceRole`
- `declaredFileNames`
- `chapterTemplateCode`
- `chapterName`
- `remoteFileName`
- `remoteSize`
- `candidateScore`
- `candidateDecision`

Quy tắc chọn file v1:

- Ưu tiên `fileTech`.
- Nếu không có `fileTech`, xét `file`, rồi `attachFiles`.
- `sharedFiles` chỉ được xét sau khi HEAD để lấy filename/extension thật.
- File có dấu hiệu bản vẽ, thiết kế, CAD, scan, quyết định, dự toán bị hạ điểm hoặc skip.
- `.doc` và `.docx` được ghi vào skip do policy v1 chỉ tải PDF/archive, không tính là lỗi download.
- Mỗi gói thầu chỉ tải một candidate chính; nếu candidate chính lỗi thì thử fallback tiếp theo.
- Khi chạy lại, downloader không tải lại file đã có trong manifest, coi record đã OCR xong là sẵn sàng dù PDF gốc đã bị xóa, tự recover PDF còn nằm trong `pdf/`, và ưu tiên retry lỗi thật trước record mới.
- File `.bin` đã HEAD thành công được cache trong `hsmt_yckt_remote_info_cache.json` để lần chạy sau không gọi HEAD lại.

Runtime YCKT mặc định:

| Path | Vai trò |
| --- | --- |
| `src/data/hsmt-yckt/hsmt_yckt_metadata.json` | Metadata P2 và role file. |
| `src/data/hsmt-yckt/hsmt_yckt_files.json` | Manifest file đã chọn/tải. |
| `src/data/hsmt-yckt/hsmt_yckt_download_failures.json` | Lỗi download thật cần retry hoặc kiểm tra. |
| `src/data/hsmt-yckt/hsmt_yckt_download_skips.json` | Candidate bị bỏ qua đúng policy như `.docx`, bản vẽ, candidate thấp ưu tiên. |
| `src/data/hsmt-yckt/hsmt_yckt_remote_info_cache.json` | Cache filename/extension lấy từ HEAD cho file `.bin`. |
| `src/data/hsmt-yckt/hsmt_yckt_ocr.json` | Kết quả OCR và path output. |
| `src/data/hsmt-yckt/pdf/` | PDF đã chọn trước OCR. Mặc định bị xóa sau OCR thành công nếu `HSMT_YCKT_KEEP_SELECTED_PDF=false`. |
| `src/data/hsmt-yckt/ocr-pdf/` | Searchable PDF sau OCR. |
| `src/data/hsmt-yckt/text/` | Text sidecar dùng cho lọc bước sau. |
| `src/data/hsmt-yckt/tmp/` | Temp archive/extract, được cleanup sau download. |

Dependency ngoài cho archive/OCR:

- 7-Zip (`7z`)
- Tesseract OCR
- Ghostscript
- OCRmyPDF
- Vietnamese traineddata cho Tesseract (`vie`)
- Python package `pdfplumber` và `pypdf`

OCR/Text flow hiện tại:

- OCRmyPDF chỉ tạo searchable PDF trong `ocr-pdf/`.
- Text trong `text/` được tách lại từ searchable PDF bằng Python helper `src/tools/extract_pdf_text.py`.
- Helper ưu tiên `pdfplumber.extract_text(layout=True)`, fallback sang `pypdf.extract_text()`.
- Quality gate đánh dấu text quá ngắn, text chỉ có `[OCR skipped...]`, hoặc file có dấu hiệu sai tài liệu như quyết định/bản vẽ/thiết kế mà không có anchor YCKT.
- DB chỉ lưu path/hash/metadata chất lượng text, không lưu raw text lớn.

## File Runtime

Không commit runtime artifacts, secrets, cookie, token, auth JSON hoặc logs.

| Path | Vai trò |
| --- | --- |
| `src/data/json/auth.json` | Auth/header/payload capture từ harvest. |
| `src/data/json/scraperdata.json` | Snapshot search CNTTT gần nhất. |
| `src/data/final_detail_data.json` | Detail records đã lấy từ snapshot. |
| `src/data/clean_data.json` | JSON clean theo 4 bảng. |
| `src/data/json/last-run-summary.json` | Summary gần nhất: `scan`, `detail`, `detailJson`, `cleanJson`, `cleanImport`, `error`. |
| `src/data/json/pipeline-job.lock` | Lock chống chạy chồng cron. |
| `src/data/json/detail-direct-checkpoint.json` | Checkpoint detail nếu job dừng giữa chừng. |
| `src/data/json/detail-direct-failures.json` | Failure detail sau retry, không chứa auth/cookie/header. |
| `src/data/logs/*.log` | Log runtime. |

## Cấu Hình Chính

Tạo `.env` từ file mẫu rồi điền thông tin DB/local phù hợp:

```powershell
Copy-Item .env.example .env
```

`.env.example` chỉ chứa giá trị mẫu an toàn. Không commit `.env`, cookie, token capture, `auth.json` hoặc runtime data.

Các biến quan trọng trong `.env`:

```env
PORT=5000
CRON_SCHEDULE=*/30 * * * *
DB_IMPORT_CHUNK_SIZE=1000
TARGET_URL=https://muasamcong.mpi.gov.vn/web/guest/contractor-selection?render=index
PUPPETEER_HEADLESS=true

DB_USER=
DB_PASSWORD=
DB_SERVER=localhost
DB_DATABASE=

SCAN_CONCURRENCY=10
SCAN_PAGE_SIZE=50
SCAN_INITIAL_PAGE_SIZE=100
SCAN_STATUS_FOR_NOTIFY=CNTTT

DETAIL_BATCH_SIZE=25
DETAIL_SAVE_EVERY_PAGES=5
DETAIL_MAX_PAGES=400
DETAIL_TARGET_RECORDS=10000
DETAIL_CONCURRENCY=10
DETAIL_REQUEST_TIMEOUT_MS=20000
DETAIL_RETRY_ATTEMPTS=3
DETAIL_RETRY_BASE_DELAY_MS=500
DETAIL_STOP_ON_AUTH_ERROR=true
DETAIL_CHUNK_DELAY_MS=700
DETAIL_MAX_CONSECUTIVE_FAILURES=30
DETAIL_ENABLED_BID_FORMS=
CLEAN_ENABLED_BID_FORMS=CGTTRG,DTRR,CHCT
DETAIL_PAGE_DELAY_MS=500
DETAIL_URL=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/online-reoffer/detail
DETAIL_URL_CHCT=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_ttc_ldt?token=1
DETAIL_URL_DTRR=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_ttc_ldt?token=1

HSMT_URL=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_hsmt?token=1
HSMT_FILE_URL=https://filemsc.muasamcong.gov.vn/edoc-proxy-service/api/un-security/file/share
HSMT_CONCURRENCY=10
HSMT_TARGET_RECORDS=10000
HSMT_CHUNK_DELAY_MS=500
HSMT_DOWNLOAD_CONCURRENCY=5
HSMT_DOWNLOAD_DELAY_MS=300

HSMT_YCKT_OUTPUT_DIR=src/data/hsmt-yckt
HSMT_YCKT_CONCURRENCY=10
HSMT_YCKT_TARGET_RECORDS=10000
HSMT_YCKT_DOWNLOAD_CONCURRENCY=7
HSMT_YCKT_DOWNLOAD_TIMEOUT_MS=20000
HSMT_YCKT_DOWNLOAD_CHECKPOINT_EVERY_BATCH=true
HSMT_YCKT_REMOTE_INFO_CACHE=true
HSMT_YCKT_DOWNLOAD_RETRY_PRIORITY=true
HSMT_YCKT_OCR_CONCURRENCY=1
HSMT_YCKT_KEEP_SELECTED_PDF=false
HSMT_YCKT_OCR_LANGUAGES=vie+eng
HSMT_YCKT_TEXT_MIN_CHARS=300
HSMT_YCKT_PYTHON_PATH=python
HSMT_YCKT_ARCHIVE_TOOL_PATH=7z
HSMT_YCKT_OCR_EXTRA_PATHS=
HSMT_YCKT_TESSDATA_PREFIX=

LOG_FLUSH_SIZE=25
LOG_FLUSH_INTERVAL_MS=2000
DELETE_LOGS_CRON=0 0 * * *
LOG_RETENTION_DAYS=7
```

## Module Chính

| Khu vực | Trách nhiệm |
| --- | --- |
| `src/pipeline/runPipeline.js` | Orchestrate full cron flow, không map SQL trực tiếp. |
| `src/scan/harvester.js` | Capture endpoint/header/cookie/payload thật. |
| `src/scan/scanner.js` | Scan smart search CNTTT và ghi snapshot. |
| `src/scan/searchClient.js` | Build payload/search API client, giữ filter `statusForNotify=CNTTT`. |
| `src/scan/scraperdata_detail.js` | Lấy detail từ snapshot. |
| `src/scan/scraperdata_clean.js` | Clean từ detail JSON sang clean JSON. |
| `src/db/cleanMapper.js` | Map detail record sang clean table rows. |
| `src/db/cleanJson.js` | Ghi `final_detail_data.json` và `clean_data.json`. |
| `src/db/cleanImporter.js` | Import clean JSON vào SQL Server. |
| `src/scan/hsmt_yckt_extractor.js` | Extract metadata Chương V/YCKT. |
| `src/scan/hsmt_yckt_downloader.js` | Chọn/tải candidate YCKT theo role và scoring. |
| `src/scan/hsmt_yckt_ocr.js` | OCR PDF, sinh searchable PDF và text sidecar. |
| `src/db/hsmtYcktImporter.js` | Import metadata/path/hash YCKT vào DB. |
| `src/logging/*` | File log và DB log. |

## Kiểm Chứng

```powershell
npm test
```

Trước khi chạy full production/pilot lớn, nên chạy nhỏ bằng env target riêng, ví dụ:

```powershell
$env:DETAIL_TARGET_RECORDS="100"
npm run job:pipeline
```

Với YCKT:

```powershell
$env:HSMT_YCKT_TARGET_RECORDS="100"
$env:HSMT_YCKT_OUTPUT_DIR="src/data/hsmt-yckt-pilot-100"
npm run job:hsmt:yckt:extract
npm run job:hsmt:yckt:download
npm run job:hsmt:yckt:ocr
npm run job:hsmt:yckt:import
```
