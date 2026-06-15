# Task 094 - Cập nhật toàn bộ luồng raw -> clean -> import DB
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Chuẩn hóa toàn bộ pipeline theo quy ước:
  - `gzip`: file nén gốc từ endpoint.
  - `raw`: JSON sau giải nén, gần response gốc nhất có thể.
  - `clean`: JSON đã làm sạch, chọn field/alias và sẵn sàng map/import database.
- Database chỉ import từ JSON `clean`.

## Thay đổi chính

- Cập nhật output paths trong `src/config/appConfig.js`:
  - Smart-search:
    - `02-smart-search/gzip`
    - `02-smart-search/raw`
    - `02-smart-search/clean`
  - Detail 3 nhóm:
    - `03-detail/gzip`
    - `03-detail/raw`
  - Contract PO:
    - `04-ho-so/smart-search/gzip`
    - `04-ho-so/smart-search/raw`
    - `04-ho-so/smart-search/clean`
    - `04-ho-so/list/gzip`
    - `04-ho-so/list/raw`
    - `04-ho-so/list/clean`
    - `04-ho-so/detail/gzip`
    - `04-ho-so/detail/raw`
    - `04-ho-so/detail/clean`
  - Clean nghiệp vụ:
    - `05-procurement-mapped`
- Cập nhật Luồng 2:
  - `scan:gzip:bulk` ghi raw page JSON vào `02-smart-search/raw`.
  - `filtered.json` và 3 file detail-input chuyển sang `02-smart-search/clean`.
  - Giữ fallback đọc legacy `02-smart-search/metadata/filtered.json` để không mất incremental cũ.
- Cập nhật Luồng 3:
  - `scan:gzip:details` ghi detail full JSON vào `03-detail/raw`.
  - `db:preview:procurement -- all` đọc `03-detail/raw` để tạo clean vào `05-procurement-mapped`.
- Cập nhật Luồng 4:
  - `scan:gzip:hoso` ghi raw/clean cho Contract PO.
  - `scan:gzip:hoso:extract` rebuild raw/clean từ các `.gz` đã tải, không gọi web.
  - Rebuild list raw từ `04-ho-so/list/gzip/*.gz`, không dựa vào file clean cũ.
- Thêm script:
  - `npm run db:preview:contract-po`
  - Script này đọc `contract-po-detail.raw.json` theo kiểu streaming, map từng object sang `contract-po-detail.clean.json`, không load cả file raw lớn vào RAM.
- Cập nhật import:
  - `db:import:contract-po` đọc từ `04-ho-so/detail/clean/contract-po-detail.clean.json`.
  - Có fallback legacy để không vỡ dữ liệu cũ.
- Cập nhật README theo thứ tự lệnh mới.

## File đã thay đổi

- `package.json`
- `README.md`
- `src/config/appConfig.js`
- `src/scan/fetchBulkGzip.js`
- `src/scan/fetchDetailGzip.js`
- `src/scan/fetchHoSoGzip.js`
- `src/scan/extractHoSoGzip.js`
- `src/db/exportProcurementMappedPreview.js`
- `src/db/exportContractPoMappedPreview.js`
- `src/db/importContractPoRecords.js`
- `test/runtimeOutputPaths.test.js`
- `test/importContractPoRecords.test.js`

## Kết quả chạy thực tế

- `npm run scan:gzip:hoso:extract`
  - Không gọi web.
  - Detail gzip đã có: `6201`
  - Raw rows extracted: `6201`
  - Clean rows extracted: `6201`
  - Missing detail: `22472`
  - Failed files: `0`
  - Thời gian: `16.551s`
  - Log: `src/data/log/contract-po-extract-offline-2026-06-05T13-43-42-094Z.log`
- `npm run db:preview:contract-po`
  - Source raw rows: `6201`
  - Clean rows: `6201`
  - Failed rows: `0`
  - Thời gian: `44.110s`
  - Log: `src/data/log/db-preview-contract-po-2026-06-05T13-45-44-374Z.log`

## Kích thước file Contract PO sau cập nhật

- `04-ho-so/list/raw/contract-po-list.raw.json`: khoảng `199.2MB`
- `04-ho-so/list/clean/contract-po-list.clean.json`: khoảng `52.9MB`
- `04-ho-so/detail/raw/contract-po-detail.raw.json`: khoảng `1.46GB`
- `04-ho-so/detail/clean/contract-po-detail.clean.json`: khoảng `24.4MB`

## Verification

- `npm test`: pass `39/39`.
- Kiểm tra shape clean Contract PO:
  - `rows = 6201`
  - Không còn field raw lớn `lotResultDTO` trong clean.
  - Vẫn giữ field/alias map DB như `contractCode`, `contractSignDate`, `contractName`, `priceAfter`, `ctPriceAfter`, `contractorCode`, `winningCode`.

## Quyết định kiến trúc

- Scan module chịu trách nhiệm tải `.gz` và tạo JSON raw.
- DB preview/mapper chịu trách nhiệm tạo clean để import.
- Import DB chỉ đọc clean.
- Contract PO raw detail rất lớn nên `db:preview:contract-po` dùng streaming parser thay vì `JSON.parse` toàn file.

## Rủi ro còn lại

- Raw Contract PO detail có thể rất lớn khi tải đủ toàn bộ `28673` contract, cần theo dõi dung lượng disk.
- Streaming parser hiện xử lý JSON array object chuẩn do chính hệ thống ghi ra; nếu format raw đổi sang dạng khác cần cập nhật parser.
- Dữ liệu Contract PO hiện vẫn thiếu `22472` detail vì web chưa tải đủ.
