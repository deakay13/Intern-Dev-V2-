# Báo Cáo Thực Hiện OCR YCKT Qua RabbitMQ Worker

## Tóm Tắt

Đã triển khai bước OCR YCKT `5.3` sau `scan:gzip:hsmt:files`. Luồng mới không tải lại file, không giải nén archive và không ghi DB. OCR chỉ tiêu thụ các row `status="selected"` có `selectedPdfPath` trong `05-hsmt/files/download/yckt-download-manifest.ndjson`, sau đó tạo PDF searchable và manifest audit.

## Quyết Định Kiến Trúc

- Chọn phương án publisher đọc manifest thay vì để downloader publish trực tiếp.
- Lý do: giữ boundary giữa download và OCR, dễ chạy lại/idempotent, không làm downloader phụ thuộc RabbitMQ/OCR toolchain.
- Trade-off: có thêm một bước `stream:hsmt:ocr:publish` sau download.
- Rủi ro còn lại: nếu manifest download không được tạo bằng `HSMT_FILE_SELECTION_MODE=primary-yckt`, OCR sẽ không có `selectedPdfPath` hợp lệ để xử lý.

## File Đã Thay Đổi

- Thêm core OCR: `src/scan/hsmtYcktOcr.js`, `src/tools/inspect_pdf_text.py`.
- Thêm RabbitMQ OCR: `src/microservices/publishHsmtYcktOcrTasks.js`, `src/microservices/hsmtYcktOcrWorker.js`.
- Cập nhật config/script/topology: `src/config/appConfig.js`, `package.json`, `src/microservices/rabbitMqClient.js`, `src/microservices/pipelineTopology.js`, `src/microservices/runStreamingLocalPipeline.js`, `src/microservices/runScheduledPipeline.js`, `src/microservices/streamingWorker.js`, `src/logging/flowLogContext.js`.
- Cập nhật tài liệu/env: `.env.example`, `README.md`.
- Thêm/cập nhật test: `test/hsmtYcktOcr.test.js`, `test/hsmtYcktOcrPublisher.test.js`, `test/hsmtYcktOcrWorker.test.js`, và các test topology/config/scheduler/log liên quan.

## Hành Vi Mới

- `stream:hsmt:ocr:publish` đọc `yckt-download-manifest.ndjson`, publish task OCR cho row `selected` có `selectedPdfPath`, ghi skip vào `hsmt-yckt-ocr-skips.ndjson`, rồi gửi done message.
- `stream:worker:hsmt-ocr` chạy preflight dependency trước khi consume queue: Python `pdfplumber`, `ocrmypdf`, Tesseract language `vie`, Ghostscript.
- PDF có text layer đủ sẽ được pass-through sang `05-hsmt/ocr-pdf`.
- PDF scan/mixed chạy `ocrmypdf` với profile V1: `--mode skip --output-type pdf -O 0 -l vie -j <jobs> --fast-web-view 0 --skip-big 3 --tesseract-timeout 15`.
- OCR output được verify có text layer và không đổi page count.
- Output audit gồm results, failures, skips, journal và summary dưới `src/data/json/05-hsmt/ocr`.
- `pipeline:streaming:local` chỉ tự chạy OCR khi `HSMT_YCKT_OCR_ENABLED=true`; mặc định tắt để tránh fail trên máy chưa cài OCR toolchain.

## Kiểm Thử

- Đã chạy kiểm tra cú pháp:
  - `node --check src\scan\hsmtYcktOcr.js`
  - `node --check src\microservices\publishHsmtYcktOcrTasks.js`
  - `node --check src\microservices\hsmtYcktOcrWorker.js`
  - `node --check src\microservices\pipelineTopology.js`
  - `node --check src\microservices\streamingWorker.js`
- Đã chạy targeted tests:
  - `node --test test\hsmtYcktOcr.test.js test\hsmtYcktOcrPublisher.test.js test\hsmtYcktOcrWorker.test.js`
  - `node --test test\runtimeOutputPaths.test.js test\microservicesTopology.test.js test\cronScheduler.test.js`
- Đã chạy full suite:
  - `npm test`: pass `141/141`.

## Chưa Chạy Pilot Live

Chưa chạy pilot live `stream:worker:hsmt-ocr` + `stream:hsmt:ocr:publish -- --limit=10` vì bước này cần dữ liệu thật từ `HSMT_FILE_SELECTION_MODE=primary-yckt` và máy chạy phải có OCR toolchain ngoài hệ thống. Lệnh pilot khuyến nghị:

```powershell
$env:HSMT_FILE_SELECTION_MODE="primary-yckt"
npm run scan:gzip:hsmt:files -- --limit=10
npm run infra:up
npm run stream:worker:hsmt-ocr
npm run stream:hsmt:ocr:publish -- --limit=10
```

## Rủi Ro Còn Lại

- Docker image streaming hiện tại chưa đóng gói `ocrmypdf`, Tesseract, Ghostscript và `pdfplumber`; nếu muốn chạy OCR trong container cần image OCR riêng.
- Worker OCR là CPU/RAM-bound; cần giữ `RABBITMQ_PREFETCH_HSMT_OCR=1` và cấu hình `HSMT_YCKT_OCR_JOBS` theo số core thực tế.
- Phase này chưa extract full text JSON và chưa ghi DB path OCR; nếu cần lưu DB phải làm migration/mapper riêng trong `src/db/*`.
