# Checklist triển khai refactor download YCKT/HSMT

## Hoàn tất

- [x] Giữ `legacy` làm mode mặc định.
- [x] Thêm `HSMT_FILE_SELECTION_MODE=legacy|compare|primary-yckt`.
- [x] Thêm cấu hình 7-Zip và remote info cache.
- [x] Tách selector/scoring YCKT thành module riêng.
- [x] Port role priority và keyword dương/âm từ V1.
- [x] Parse `fileTech`, `file`, `attachFiles`, `sharedFiles`, `filePaint`, `fileDesign*`.
- [x] Merge duplicate `fileId` và giữ role cao nhất.
- [x] Group candidate theo gói thầu và chọn primary/fallback.
- [x] Sinh artifact `selection/yckt-file-candidates.ndjson`.
- [x] Sinh artifact `selection/yckt-file-selection-manifest.ndjson`.
- [x] Sinh artifact `selection/yckt-file-compare.ndjson` cho compare mode.
- [x] Stream download vào file tạm, tính SHA-256 và rename atomic.
- [x] Validate PDF magic cho PDF trực tiếp và PDF extract từ archive.
- [x] Ghi `download/yckt-download-manifest.ndjson`.
- [x] Ghi `download/yckt-download-failures.ndjson`.
- [x] Ghi `download/yckt-download-skips.ndjson`.
- [x] Ghi `download/yckt-download-journal.ndjson`.
- [x] Hỗ trợ `.zip`, `.rar`, `.7z` qua `7z l -slt` và `7z e`.
- [x] Chỉ extract PDF YCKT được chọn từ archive.
- [x] Ghi `selected-source` và `selected-pdf` cho OCR handoff.
- [x] Cập nhật `.env.example`.
- [x] Cập nhật `README.md`.
- [x] Cập nhật topology service 5.2.
- [x] Thêm test selector.
- [x] Thêm test archive.
- [x] Thêm test downloader.
- [x] Thêm guard retry/concurrency/timeout cho downloader mới.
- [x] Gom tham số xử lý candidate vào context object.
- [x] Giảm double I/O trong compare mode.
- [x] Thêm test remote info HEAD/cache.
- [x] Thêm test fallback candidate khi primary lỗi.
- [x] Thêm test missing 7-Zip và archive ambiguous.
- [x] Thêm test collect orchestration và mode routing.
- [x] Chạy `npm test`: pass 126/126.
- [x] Ghi report tiếng Việt.

## Chưa thực hiện do thiếu dữ liệu runtime/live endpoint

- [ ] Dry-run `compare` trên dữ liệu thật: bị chặn vì thiếu `src/data/json/05-hsmt/extracted/detail.ndjson`.
- [ ] Dry-run `primary-yckt` trên dữ liệu thật: bị chặn vì thiếu `src/data/json/05-hsmt/extracted/detail.ndjson`.
- [ ] Pilot live download `--limit=100`: chưa chạy vì thiếu input extracted và không gọi endpoint thật trong test.

## Cần làm trước khi bật `primary-yckt` mặc định

- [ ] Chạy lại `npm run scan:gzip:hsmt:extract` để có `05-hsmt/extracted/*.ndjson`.
- [ ] Chạy `npm run scan:gzip:hsmt:files -- --dry-run --mode=compare --limit=100`.
- [ ] Đọc `selection/yckt-file-compare.ndjson` để đo selected-in-legacy, số package không có candidate và các reason quarantine.
- [ ] Cài/validate 7-Zip trong môi trường chạy archive.
- [ ] Chạy pilot `npm run scan:gzip:hsmt:files -- --mode=primary-yckt --limit=100`.
