# Task 092 - Luồng 4 vừa tải vừa clean extract

## Mục tiêu

- Luồng 4 phải vừa tải `.gz` vừa tạo extracted JSON sạch phục vụ mapping/import cuối pipeline.
- Không import database trong Luồng 4.
- Giữ raw `.gz` đầy đủ để có thể kiểm tra lại response gốc.

## Thay đổi đã thực hiện

- Tách helper mapping extracted Contract PO dùng chung:
  - `src/scan/contractPoExtractMapper.js`
- Cập nhật `src/scan/fetchHoSoGzip.js`:
  - Khi tải hoặc load lại detail `.gz`, ghi ngay row vào `contract-po-detail.json`.
  - Row extracted chỉ giữ các field cần mapping, không giữ raw field lớn như `lotResultDTO`.
  - List extracted dùng contract summary thay vì full response list.
  - Manifest đổi mode thành `contract-po-download-and-clean-extract`.
- Cập nhật `src/scan/extractHoSoGzip.js`:
  - Recovery offline dùng cùng helper clean extract với luồng tải chính.
- Cập nhật `README.md`:
  - Ghi rõ `scan:gzip:hoso` tải raw `.gz` và ghi extracted JSON sạch ngay trong lúc chạy.
  - Ghi rõ lệnh này không import DB.
- Cập nhật test:
  - Kiểm tra extracted row sạch không chứa raw field lớn.

## File đã thay đổi

- `README.md`
- `src/scan/contractPoExtractMapper.js`
- `src/scan/fetchHoSoGzip.js`
- `src/scan/extractHoSoGzip.js`
- `test/contractPoPayload.test.js`

## Verification

- `npm test`: pass `36/36`.
- `npm run scan:gzip:hoso:extract`: pass offline với dữ liệu `.gz` hiện có.

## Kết quả extract offline kiểm tra lại

- Detail gzip đã có: `6201`
- Detail rows extracted: `6201`
- Detail còn thiếu: `22472`
- File lỗi: `0`
- Thời gian: `4.564s`
- Log: `src/data/log/contract-po-extract-offline-2026-06-05T12-15-09-356Z.log`

## Quyết định kiến trúc

- Scan module chỉ quản lý source-system interaction, raw gzip và extracted JSON sạch.
- DB import vẫn nằm riêng ở `src/db/importContractPoRecords.js`.
- Lý do:
  - Có thể dừng web giữa chừng mà vẫn giữ được raw `.gz`.
  - Có thể tạo lại extracted sạch từ `.gz` mà không gọi web.
  - Import chỉ chạy ở cuối khi toàn bộ dữ liệu clean đã sẵn sàng.

## Rủi ro còn lại

- Nếu chạy `scan:gzip:hoso` với `CONTRACT_PO_FORCE_REFRESH=false` và còn `contract-po-list.json` cũ full response, job có thể reuse file đó để tạo detail input. Khi crawl lại từ đầu hoặc force refresh, list extracted mới sẽ là dạng summary sạch.
