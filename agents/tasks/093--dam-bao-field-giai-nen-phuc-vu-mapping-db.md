# Task 093 - Đảm bảo field giải nén phục vụ mapping database

## Mục tiêu

- Đảm bảo các output sau giải nén giữ đủ field/alias có khả năng map vào database.
- Giảm tối đa trường `"Không có dữ liệu"` do field bị rơi trong quá trình lọc/extract.
- Vẫn giữ raw `.gz` đầy đủ để có thể kiểm tra lại response gốc.

## Phạm vi rà soát

- Luồng 2: smart-search gzip metadata.
- Luồng 3: detail gzip 3 nhóm `ttc-ldt`, `ttc-vk-adb`, `detail`.
- Luồng 4: Contract PO list/detail gzip.
- Luồng recovery offline Contract PO: `scan:gzip:hoso:extract`.

## Thay đổi đã thực hiện

- Mở rộng `SMART_SEARCH_FALLBACK_FIELDS` trong `src/scan/fetchBulkGzip.js`:
  - Bổ sung các field/alias đang map DB như `planName`, `projectName`, `capitalDetail`, `contractType`, `ctype`, `bidEstimatePrice`, `bidGuaranteeValue`, `decisionNo`, `decisionAgency`, `lotNo`, `lotName`, `reofferPriceFinal`, `winningPrice`, `chapterCode`, `formCode`, `formValue`.
- Mở rộng Contract PO extracted mapper:
  - Giữ thêm `ctName`, `ctPriceAfter`, `winningCode`, `winningContractorName`, `publicDate`.
  - Những field này giúp map tên hợp đồng, giá sau thuế và nhà thầu khi detail thiếu field chuẩn.
- Thêm `normalizeContractPoListRows`:
  - Khi reuse `contract-po-list.json` cũ/full response, job sẽ normalize về JSON sạch.
  - Không giữ field raw lớn như `lotResultDTO`.
- Cập nhật Contract PO importer:
  - `contractName || ctName` -> `TenHopDong`.
  - `priceAfter || ctPriceAfter` -> `GiaSauThue_VNĐ`.
  - `contractorCode || winningCode` -> `MaDinhDanh`.
  - `contractorName || winningContractorName` -> `TenNhaThau`.
- Cập nhật README để mô tả rõ raw-vs-clean và các field/alias được giữ.

## Kết quả dữ liệu hiện tại

- Đã chạy `npm run scan:gzip:hoso:extract` offline, không gọi web.
- `contract-po-list.json` đã được normalize:
  - Từ khoảng `193MB` xuống `52.9MB`.
  - Số dòng list: `5704`.
- `contract-po-detail.json` sau normalize:
  - Kích thước khoảng `24.4MB`.
  - Số dòng detail đã extract: `6201`.
  - Field raw lớn `lotResultDTO`: không còn trong extracted clean.
- Raw `.gz` vẫn giữ nguyên trong:
  - `src/data/json/04-ho-so/list/gzip/*.gz`
  - `src/data/json/04-ho-so/detail/gzip/*.gz`

## Verification

- `npm test`: pass `38/38`.
- `npm run scan:gzip:hoso:extract`: pass, `failed=0`.
- Kiểm tra shape JSON:
  - List/detail Contract PO còn các field map DB.
  - Không còn `lotResultDTO` trong extracted clean.

## Quyết định kiến trúc

- Luồng 3 detail giữ raw JSON đầy đủ trong extracted vì mapper nghiệp vụ cần dò sâu nhiều shape/alias khác nhau.
- Luồng 4 Contract PO dùng extracted clean vì raw Contract PO có field rất lớn; các field cần map DB đã được whitelist rõ.
- Raw response đầy đủ luôn nằm trong `.gz`, nên nếu phát hiện alias mới vẫn có thể rebuild extracted mà không cần gọi web.

## Rủi ro còn lại

- Nếu response gốc có alias mới chưa nằm trong whitelist, cột tương ứng vẫn có thể thành `"Không có dữ liệu"`.
- Cần tiếp tục dùng raw `.gz` để audit coverage khi có dữ liệu mới hoặc khi thêm bảng/cột mới.
