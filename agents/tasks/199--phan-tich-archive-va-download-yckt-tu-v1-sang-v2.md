# Phân tích xử lý ZIP/RAR/7Z và tối ưu download YCKT từ V1 sang V2

## Kết luận ngắn

Có, nếu muốn xử lý đủ `.zip`, `.rar`, `.7z` như V1 thì V2 nên cấu hình thêm 7-Zip hoặc công cụ tương đương. Với yêu cầu hiện tại, 7-Zip là lựa chọn thực dụng nhất vì:

- Node.js không có API chuẩn để xử lý đủ ZIP/RAR/7Z.
- Thêm npm package chỉ giải quyết một phần, thường chỉ ZIP.
- V1 đã dùng `7z l -slt` để list archive và `7z e` để extract đúng entry cần chọn.

Tuy nhiên cần phân biệt rõ:

- Nếu portal chỉ cấp `fileId` của một file `.zip/.rar/.7z`, ta vẫn phải tải archive đó ít nhất một lần để biết bên trong có gì.
- Không thể tải trực tiếp file PDF nằm trong archive từ portal nếu portal không có endpoint riêng cho archive entry.
- Có thể tối ưu giống V1 bằng cách **không tải tất cả file metadata**, chỉ tải candidate tốt nhất; nếu candidate là archive thì tải archive vào thư mục tạm, list PDF bên trong, extract đúng PDF YCKT, rồi xóa archive tạm.

Mục tiêu đúng cho V2 không phải là "không bao giờ tải ZIP", mà là:

```text
Chỉ tải fileId ứng viên tốt nhất của mỗi gói thầu.
Nếu ứng viên là PDF/DOC/DOCX thì dùng trực tiếp.
Nếu ứng viên là ZIP/RAR/7Z thì tải tạm archive, extract đúng PDF YCKT, xóa archive tạm.
Không lưu archive như output chính trừ khi cần audit/debug.
```

## V2 hiện tại đang thiếu gì

`src/scan/downloadHsmtTechnicalFiles.js` hiện đang:

- đọc `src/data/json/05-hsmt/extracted/detail.ndjson`;
- đọc `src/data/json/05-hsmt/extracted/ttc-ldt.ndjson`;
- chỉ xét chapter:
  - `detail` -> `P1`;
  - `ttc-ldt` -> `P2`;
- duyệt đệ quy `formValue`;
- gặp object có `fileName` và `fileId` hợp lệ thì kiểm tra tên có biến thể kỹ thuật:
  - `yeu cau ky thuat`;
  - `yc ky thuat`;
  - `yckt`;
  - `thong so ky thuat`;
  - `ky thuat`;
- ghi tất cả file matching vào `technical-requirement-files.ndjson`;
- tải từng file theo `fileId` vào `src/data/json/05-hsmt/files/download/{group}/...`.

Điểm yếu:

- Không hiểu role trong `formValue` như `fileTech`, `file`, `attachFiles`, `sharedFiles`, `filePaint`, `fileDesign`.
- Không có scoring để chọn một candidate tốt nhất cho mỗi gói.
- Không có negative keyword để loại bản vẽ, thiết kế, CAD, quyết định, dự toán.
- Không có `HEAD`/remote-info cache để lấy filename/extension thật khi metadata chỉ có tên dạng generated.
- Không validate PDF magic/hash khi tải.
- Không xử lý archive `.zip/.rar/.7z`.
- Có thể tải nhiều file "có chữ kỹ thuật" nhưng không phải file YCKT chính.

## V1 làm tốt hơn ở đâu

V1 có các điểm có thể port:

### 1. Chọn file theo role, không duyệt mù toàn bộ object

Trong `D:\Intern-Dev\src\scan\hsmt_yckt_utils.js`, V1 ưu tiên:

```text
fileTech -> file -> attachFiles -> sharedFiles
```

Role score:

```text
fileTech: 100
file: 80
attachFiles: 55
sharedFiles: 20
filePaint/fileDesign: 5
```

Điểm này quan trọng hơn việc chỉ match tên file. Nếu một file nằm ở role `fileTech`, nó có xác suất là YCKT cao hơn nhiều so với file nằm trong `sharedFiles`.

### 2. Positive/negative keyword

V1 có positive keywords:

- `chuong v`
- `chuong 5`
- `yeu cau ky thuat`
- `yeu cau ve ky thuat`
- `yc ky thuat`
- `tieu chuan ky thuat`
- `yckt`
- `tckt`

V1 cũng có negative keywords:

- `ban ve`
- `bv`
- `thiet ke`
- `cad`
- `quyet dinh`
- `du toan`
- `tien do`
- `de cuong`

V2 hiện thiếu negative list, nên dễ tải nhầm bản vẽ/thiết kế nếu tên file có chữ kỹ thuật.

### 3. Mỗi gói chỉ chọn một primary candidate

V1 group metadata theo gói/file set, resolve candidates, sort theo score, rồi thử tải từ candidate tốt nhất xuống fallback. Khi một candidate thành công, các candidate thấp hơn được ghi skip với reason `skipped_lower_priority`.

Đây là điểm nên port trực tiếp về mặt hành vi.

### 4. Resolve filename thật trước khi tải

V1 có bước `HEAD` để đọc:

- `content-disposition`;
- filename thật;
- extension thật;
- size;
- content type.

Nó cache kết quả vào `hsmt_yckt_remote_info_cache.json`. Điều này giúp các file tên `.bin` hoặc tên sinh từ `fileId` vẫn được phân loại đúng mà không GET toàn bộ file nhiều lần.

V2 nên có cơ chế tương đương, nhưng phải adapt endpoint query-param:

```text
FILE_DOWNLOAD_BROWSER_PUBLIC_URL?fileId=<id>
```

Không dùng nguyên kiểu V1:

```text
fileUrl/fileId
```

### 5. Archive chỉ là source tạm

V1 xử lý archive theo quy trình:

```text
download archive -> 7z l -slt -> lọc PDF entries -> chọn entry YCKT -> 7z e đúng entry -> copy selected PDF -> xóa tmp
```

Nó không extract toàn bộ archive làm output chính.

Đây là cách phù hợp cho V2.

## Có cần cài 7-Zip không?

Có, nếu muốn xử lý đủ `.zip`, `.rar`, `.7z`.

Khuyến nghị cấu hình V2:

```dotenv
HSMT_FILE_ARCHIVE_TOOL_PATH=7z
HSMT_FILE_KEEP_ARCHIVE=false
HSMT_FILE_KEEP_ARCHIVE_ON_FAILURE=true
HSMT_FILE_ARCHIVE_EXTRACT_TIMEOUT_MS=120000
```

Trên Windows:

- Cài 7-Zip.
- Đảm bảo `7z.exe` có trong `PATH`, hoặc set đường dẫn đầy đủ:

```dotenv
HSMT_FILE_ARCHIVE_TOOL_PATH=C:\Program Files\7-Zip\7z.exe
```

Trong Docker:

- Cần image/service có 7-Zip.
- Nếu dùng Debian/Ubuntu base image, thường dùng package `p7zip-full` hoặc package 7-Zip tương ứng với image.
- Không nên bắt tất cả worker HTTP đều chứa OCR/7z nếu chỉ OCR worker cần dùng; nhưng file-download worker cần 7z nếu nó chịu trách nhiệm chọn PDF từ archive.

Tesseract/Ghostscript/OCRmyPDF không thay thế 7-Zip:

- 7-Zip: mở archive.
- Ghostscript/Tesseract/OCRmyPDF: OCR PDF sau khi đã có PDF.

## Có thể không tải cả ZIP không?

Chỉ có thể nếu dữ liệu HSMT có một `fileId` riêng trỏ trực tiếp tới PDF YCKT.

Nếu chỉ có một `fileId` trỏ tới archive:

- `HEAD` chỉ biết tên/size/content type của archive.
- Không biết danh sách file bên trong.
- Không thể chạy `7z l` trên remote URL bằng endpoint hiện tại.
- Muốn chọn entry bên trong thì phải có archive local.

Vì vậy câu đúng là:

```text
Không tải mọi file kỹ thuật dư thừa.
Nhưng nếu candidate duy nhất là ZIP/RAR/7Z thì vẫn phải tải archive đó một lần.
Sau đó chỉ extract đúng PDF cần chọn và xóa archive tạm.
```

Nếu người dùng muốn "không lưu ZIP", ta làm được.
Nếu người dùng muốn "không tải ZIP qua mạng", chỉ làm được khi portal có endpoint download entry bên trong archive, hiện chưa thấy bằng chứng có endpoint này.

## Thiết kế đề xuất cho V2

### Phase 1 - Port selector trước, chưa đụng OCR

Cập nhật hoặc tách mới từ `downloadHsmtTechnicalFiles.js`:

```text
src/scan/hsmtYcktFileSelector.js
```

Nhiệm vụ:

- Parse `formValue` theo role như V1.
- Lấy `fileTech`, `file`, `attachFiles`, `sharedFiles`, `filePaint`, `fileDesign*`.
- Gắn:
  - `sourceRoles`;
  - `primarySourceRole`;
  - `declaredFileNames`;
  - `chapterCode`;
  - `formCode`;
  - `dtoId`;
  - `notifyNo`;
  - `group`.
- Score bằng positive/negative keywords.
- Mỗi gói chỉ chọn candidate tốt nhất, giữ fallback list.
- Ghi manifest ứng viên:

```text
src/data/json/05-hsmt/files/yckt-file-candidates.ndjson
src/data/json/05-hsmt/files/yckt-file-selection-manifest.json
```

Kết quả mong muốn: số file cần tải giảm mạnh so với cách "match mọi fileName chứa kỹ thuật".

### Phase 2 - Remote info cache

Thêm bước resolve filename thật:

- `HEAD downloadUrl(fileId)` nếu endpoint hỗ trợ.
- Nếu `HEAD` không hỗ trợ, fallback thận trọng:
  - GET chỉ khi candidate đủ score;
  - stream ra `.part`;
  - dùng `content-disposition` từ GET để cập nhật filename thật.

Ghi cache:

```text
src/data/json/05-hsmt/files/yckt-remote-info-cache.json
```

Nên lưu:

- `fileId`;
- `remoteFileName`;
- `fileExt`;
- `remoteSize`;
- `contentType`;
- `resolvedAt`.

### Phase 3 - Download selected source, không download mọi file

Thay vì tải toàn bộ `technical-requirement-files.ndjson`, downloader mới nên xử lý theo group/gói:

```text
for each package:
  resolve candidates
  sort by score
  try candidate 1
  if fail -> candidate 2
  if success -> mark lower priority candidates skipped
```

Output nên tách:

```text
src/data/json/05-hsmt/files/selected-source/
src/data/json/05-hsmt/files/selected-pdf/
src/data/json/05-hsmt/files/yckt-download-manifest.ndjson
src/data/json/05-hsmt/files/yckt-download-failures.ndjson
src/data/json/05-hsmt/files/yckt-download-skips.ndjson
src/data/json/05-hsmt/files/yckt-download-journal.ndjson
```

Với PDF:

- stream vào `.part`;
- validate `%PDF-`;
- tính SHA-256;
- atomic rename.

Với DOC/DOCX/XLSX:

- không OCR;
- ghi pass-through metadata;
- có thể copy/link vào selected-source.

Với ZIP/RAR/7Z:

- stream archive vào temp;
- chạy `7z l -slt`;
- lọc PDF entries;
- dùng `selectPdfCandidate`;
- chạy `7z e <archive> <entry> -o<tmp> -y`;
- validate PDF;
- copy vào `selected-pdf`;
- xóa temp archive/extracted nếu success.

### Phase 4 - OCR trên selected-pdf

Sau khi có `selected-pdf`, OCR script chỉ cần đọc manifest đã chọn:

```text
src/data/json/05-hsmt/files/yckt-download-manifest.ndjson
```

và xử lý các row có:

```text
selectedPdfPath
selectionStatus=selected
selectionConfidence=high
```

Điểm này giúp OCR không phải biết logic archive/download.

### Phase 5 - RabbitMQ sau khi offline ổn

Sau khi selector/downloader/OCR offline ổn, mới tách service:

```text
hsmt-file-select-service
hsmt-file-download-service
hsmt-ocr-worker-service
```

Nhưng giai đoạn đầu nên giữ offline script để giảm rủi ro.

## Cấu hình đề xuất cho V2

```dotenv
HSMT_FILE_SELECTION_MODE=primary-yckt
HSMT_FILE_PER_PACKAGE_LIMIT=1
HSMT_FILE_REMOTE_INFO_CACHE=true
HSMT_FILE_HEAD_TIMEOUT_MS=15000

HSMT_FILE_DOWNLOAD_CONCURRENCY=4
HSMT_FILE_DOWNLOAD_DELAY_MS=100
HSMT_FILE_DOWNLOAD_FORCE_REFRESH=false
HSMT_FILE_DOWNLOAD_RETRY_PRIORITY=true
HSMT_FILE_DOWNLOAD_CHECKPOINT_EVERY_GROUPS=25

HSMT_FILE_ARCHIVE_TOOL_PATH=7z
HSMT_FILE_ARCHIVE_EXTRACT_TIMEOUT_MS=120000
HSMT_FILE_KEEP_ARCHIVE=false
HSMT_FILE_KEEP_ARCHIVE_ON_FAILURE=true

HSMT_OCR_ENABLED=true
HSMT_OCR_CONCURRENCY=2
HSMT_OCR_JOBS=2
HSMT_OCR_LANGUAGES=vie
HSMT_OCR_EXTRA_PATHS=
HSMT_OCR_TESSDATA_PREFIX=
```

Giá trị concurrency phải benchmark sau. Không nên mặc định "mạnh nhất" bằng cách tăng quá cao vì endpoint file download và host browser-public có thể nghẽn.

## Các file nên tham khảo/port từ V1

| V1 | Port sang V2 như thế nào |
| --- | --- |
| `src/scan/hsmt_yckt_utils.js` | Port phần role parsing, keyword classification, scoring, archive PDF candidate selection |
| `src/scan/hsmt_yckt_downloader.js` | Port có chọn lọc: remote info cache, group candidate resolution, archive list/extract, SHA-256 reuse, journal/checkpoint |
| `src/scan/hsmt_yckt_file.js` | Port stream-to-file có hash, PDF magic validation, hardlink/copy reuse |
| `src/scan/hsmt_yckt_ocr.js` | Dùng sau khi có `selectedPdfPath`; không gắn vào downloader |
| `src/tools/inspect_pdf_text.py` | Port để OCR/native fast-path |

Không nên port nguyên:

- `hsmt_yckt_extractor.js`, vì V2 đã có `fetchHsmtGzip.js` và `extractHsmtGzip.js`.
- `hsmt_yckt_download_ocr.js` nguyên trạng, vì V2 nên tách download và OCR theo luồng hiện tại.

## Kiểm thử cần có

Nên thêm test cho selector/downloader trước khi đụng live endpoint:

- `fileTech` được chọn trước `file`/`attachFiles`.
- `filePaint`/`fileDesign` bị reject dù tên có vẻ kỹ thuật.
- Tên có `bản vẽ`, `thiết kế`, `CAD`, `dự toán` bị skip/penalty.
- Multiple high-confidence PDF trong archive -> `ambiguous_pdf_selection`.
- Archive không có PDF -> `no_pdf_in_archive`.
- Archive có PDF nhưng không có keyword YCKT -> `no_yckt_pdf_in_archive`.
- PDF trực tiếp invalid magic -> retry/failure rõ.
- File trùng SHA-256 -> reuse/hardlink.
- Generated filename -> dùng remote info cache.
- Rerun không download lại selected PDF đã có.

## Kiến nghị triển khai thực tế

1. Trước hết port selector/scoring của V1 vào V2 và tạo dry-run manifest để so sánh:
   - hiện tại V2 sẽ tải bao nhiêu file;
   - selector mới sẽ chọn bao nhiêu file;
   - bao nhiêu file bị skip vì lower priority/negative keyword.
2. Sau đó thêm downloader selected-source với 7-Zip, nhưng chưa OCR.
3. Chạy pilot nhỏ `--limit=100` để kiểm tra số ZIP/RAR/7Z, số PDF chọn được, số ambiguous.
4. Khi selected PDF ổn, mới gắn OCR.
5. Sau khi offline script ổn, mới đưa vào scheduler/RabbitMQ.

## Verification

- Đã đọc logic V1:
  - `D:\Intern-Dev\src\scan\hsmt_yckt_utils.js`
  - `D:\Intern-Dev\src\scan\hsmt_yckt_downloader.js`
  - `D:\Intern-Dev\src\scan\hsmt_yckt_file.js`
  - `D:\Intern-Dev\src\scan\hsmt_yckt_extractor.js`
  - `D:\Intern-Dev\README.md`
  - `D:\Intern-Dev\.env.example`
- Đã đọc logic V2:
  - `D:\Intern-Dev-V2-\src\scan\downloadHsmtTechnicalFiles.js`
  - `D:\Intern-Dev-V2-\src\config\appConfig.js`
  - `D:\Intern-Dev-V2-\README.md`
- Không chạy `npm test` vì đây là phân tích/kế hoạch, chưa sửa logic runtime.
