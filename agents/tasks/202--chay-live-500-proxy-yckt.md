# Báo cáo chạy live 500 dữ liệu với proxy và download YCKT

## Mục tiêu

Người dùng cung cấp 10 proxy mới và yêu cầu cấu hình vào `.env`, sau đó chạy thử luồng chính với 500 dữ liệu. Phạm vi thực hiện gồm:

- Cấu hình proxy pool mới cho các flow crawl chính.
- Chạy streaming local pipeline với `PAGE_START=0`, `PAGE_END=9`, `PAGE_SIZE=50`.
- Chạy extract HSMT và download YCKT mode `primary-yckt`.
- Xử lý blocker phát sinh trong quá trình chạy live.

## Cấu hình đã áp dụng

- Bật `PROXY_MANAGER_ENABLED=true`.
- Đưa 10 proxy người dùng cung cấp vào các pool:
  - `PROXY_POOL`
  - `PROXY_POOL_DETAIL`
  - `PROXY_POOL_CONTRACTOR_RESULT`
  - `PROXY_POOL_CONTRACT_PO`
  - `PROXY_POOL_HSMT`
  - `PROXY_POOL_FILE_DOWNLOAD`
- Đặt `PROXY_DIRECT_FLOW_KEYS=auth` để các flow crawl chính dùng proxy pool, còn auth vẫn đi direct.
- Đặt `PAGE_END=9`, tương ứng 10 page x 50 record = 500 record crawl đầu vào.
- Đặt `HSMT_FILE_SELECTION_MODE=primary-yckt`.
- Đặt `HSMT_FILE_ARCHIVE_TOOL_PATH` trỏ tới 7-Zip khả dụng trên máy.
- Đổi `FILE_DOWNLOAD_BROWSER_PUBLIC_URL` sang endpoint file public trực tiếp của portal thay vì `localhost:1234`.

Không ghi lại credential proxy trong báo cáo này.

## Kết quả chạy live streaming 500

Lệnh:

```powershell
npm run pipeline:streaming:local
```

Kết quả Luồng 2:

- Crawl 10 page, tương ứng 500 record nguồn.
- Do `MERGE_MODE=incremental`, chỉ publish 147 record mới/cập nhật.
- Bỏ qua 353 record trùng/không đổi.
- Ghi `filtered.ndjson` cuối cùng 10.145 record.

Kết quả worker:

- `detail`: 147/147 thành công, phát 147 task HSMT.
- `contractor-result`: 147/147 thành công, nhưng parent pipeline bị fail ở shutdown do `Channel closed`.
- `hoso`: 147/147 thành công.
- `hsmt`: 147 processed, 146 success, 1 skipped, 0 failed.

Queue RabbitMQ sau khi dọn:

- `detail-tasks`: 0 ready, 0 unacked.
- `contractor-result-tasks`: 0 ready, 0 unacked.
- `hoso-tasks`: 0 ready, 0 unacked.
- `hsmt-tasks`: 0 ready, 0 unacked.
- `hsmt-ocr-tasks`: 0 ready, 0 unacked.

## Blocker và xử lý

### 1. Service download `localhost:1234` không chạy

`Test-NetConnection localhost:1234` trả về `TcpTestSucceeded=False`. V2 không chứa service này, V1 cũng không có route tương ứng.

Xử lý:

- Kiểm tra endpoint file public trực tiếp:
  `https://filemsc.muasamcong.gov.vn/edoc-proxy-service/api/un-security/file/share/{fileId}`
- Node bị lỗi CA `UNABLE_TO_VERIFY_LEAF_SIGNATURE` nếu chạy mặc định.
- Chạy với `$env:NODE_OPTIONS="--use-system-ca"` thì endpoint trả đúng PDF/ZIP.
- Cập nhật `.env` để dùng endpoint public trực tiếp.
- Cập nhật README ghi chú yêu cầu `NODE_OPTIONS=--use-system-ca` khi cần.

### 2. Worker shutdown gây `Channel closed`

Trong live run, `contractor-result` đã ghi result success nhưng parent `pipeline:streaming:local` fail vì worker đóng channel trong khi còn handler retry đang chạy.

Xử lý:

- Sửa `src/microservices/streamingWorker.js`.
- Thêm `activeTaskHandlers`.
- Worker chỉ resolve khi đã đủ `processed >= expectedTasks` và `activeTaskHandlers === 0`.
- Mục tiêu là không cancel/close RabbitMQ channel khi vẫn còn task handler đang ack.

### 3. Test phụ thuộc `.env` live

Sau khi đổi `.env`, một số test cũ giả định `smart-search` luôn đi direct.

Xử lý:

- Sửa `test/localProxyRouter.test.js` để tự set/restore proxy config trong test.
- Sửa `test/runtimeOutputPaths.test.js` để kiểm contract kiểu dữ liệu thay vì hard-code `smart-search` phải direct.
- Sửa cleanup tạm của `test/hsmtYcktOcr.test.js` với retry để tránh `EBUSY` trên Windows.
- Sửa `test/hsmtYcktDownloader.test.js` đọc NDJSON bằng filter dòng rỗng.

## Kết quả extract HSMT

Lệnh:

```powershell
npm run scan:gzip:hsmt:extract
```

Kết quả:

- `detail`: 1.860 gzip, 1.860 rows.
- `ttc-ldt`: 1.237 gzip, 1.237 rows.
- `ttc-vk-adb`: 0 gzip, 0 rows.
- Failed files: 0.

## Kết quả download YCKT primary-yckt 500

Lệnh chạy live:

```powershell
$env:NODE_OPTIONS="--use-system-ca"
npm run scan:gzip:hsmt:files -- --mode=primary-yckt --limit=500
```

Kết quả selector:

- `totalPackages`: 1.472.
- `limitedPackages`: 500.
- `totalCandidates`: 758.
- `packagesWithDownloadCandidate`: 488.
- `packagesWithoutDownloadCandidate`: 12.

Kết quả download:

- `totalGroups`: 500.
- `selected`: 478.
- `failed`: 4.
- `skipped`: 20.
- Thời gian: khoảng 20,4 phút.

Manifest chi tiết:

- `manifestRows`: 478.
- `status=selected`: 293 row có PDF sẵn cho OCR.
- `status=downloaded`: 185 row tải được source nhưng chưa có `selectedPdfPath`.
- `sourceType=pdf`: 291.
- `sourceType=archive`: 2.
- `sourceType=other`: 185.
- `selectedPdfRows`: 293.

Failure reasons:

- `archive_list_failed`: 1.
- `download_timeout`: 1.
- `invalid_pdf_magic`: 2.

Skip reasons:

- `unsupported_extension`: 1.
- `no_download_candidate`: 12.
- `no_yckt_pdf_in_archive`: 2.
- `no_pdf_in_archive`: 3.
- `skipped_lower_priority`: 2.

Output chính:

- `src/data/json/05-hsmt/files/download/yckt-download-manifest.ndjson`
- `src/data/json/05-hsmt/files/download/yckt-download-failures.ndjson`
- `src/data/json/05-hsmt/files/download/yckt-download-skips.ndjson`
- `src/data/json/05-hsmt/files/download/yckt-download-journal.ndjson`
- `src/data/json/05-hsmt/files/selected-source/`
- `src/data/json/05-hsmt/files/selected-pdf/`

## File code đã thay đổi

- `README.md`
- `src/microservices/streamingWorker.js`
- `test/hsmtYcktDownloader.test.js`
- `test/hsmtYcktOcr.test.js`
- `test/localProxyRouter.test.js`
- `test/runtimeOutputPaths.test.js`

`.env` cũng đã được cập nhật trực tiếp trên máy nhưng là runtime artifact/gitignored.

## Kiểm chứng

- `npm run infra:check`: RabbitMQ và Redis healthy.
- `npm run pipeline:streaming:local`: chạy live 500 input record; parent fail do bug shutdown cũ nhưng các worker chính ghi result như trên.
- `npm run scan:gzip:hsmt:extract`: pass, failed files = 0.
- `npm run scan:gzip:hsmt:files -- --mode=primary-yckt --limit=500`: pass, 478 selected/downloaded rows.
- `node --test test\hsmtYcktOcr.test.js test\localProxyRouter.test.js test\runtimeOutputPaths.test.js`: pass 17/17.
- `node --test test\hsmtYcktDownloader.test.js`: pass 10/10.
- `npm test`: pass 141/141.

## Rủi ro còn lại

- Lượt streaming live ban đầu dùng code cũ nên parent pipeline fail ở `contractor-result`; đã vá code nhưng chưa chạy lại full 500 từ đầu sau patch.
- Với `MERGE_MODE=incremental`, crawl 500 record không đồng nghĩa publish đủ 500 task nếu dữ liệu đã tồn tại. Lượt này chỉ publish 147 record mới/cập nhật.
- Endpoint file public trực tiếp cần `NODE_OPTIONS=--use-system-ca` trên máy Windows hiện tại; nếu chạy ở môi trường khác cần kiểm tra CA store.
- Một file RAR timeout tới attempt 11 làm batch kéo dài. Nên cân nhắc cấu hình retry/timeout riêng cho pilot download để một file xấu không kéo cả batch quá lâu.
- 185 row `sourceType=other` tải được source nhưng chưa có PDF handoff cho OCR; OCR hiện chỉ xử lý 293 row có `selectedPdfPath`.
