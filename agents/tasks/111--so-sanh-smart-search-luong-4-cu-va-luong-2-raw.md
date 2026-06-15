# So sánh smart-search riêng luồng 4 cũ và smart-search raw luồng 2

## Mục tiêu

- Giải thích smart-search riêng của luồng 4 cũ lấy dữ liệu như thế nào.
- So sánh số lượng với smart-search gốc chưa filtered của luồng 2.

## Smart-search riêng luồng 4 cũ

- Endpoint:
  - `POST /o/egp-portal-contractor-selection-v2/services/smart/search?token=...`
- Payload chính:
  - `index=es-contractor-selection`
  - `type=es-ct-contract`
  - `matchFields=notifyNo,bidName,contractCode`
- Ý nghĩa:
  - Đây là search theo dữ liệu hợp đồng/Contract PO.
  - Kết quả trả về thiên về các bản ghi đã có liên quan đến contract.
- Log kiểm tra:
  - `src/data/log/contract-po-gzip-2026-06-06T18-07-08-634Z.log`
- Kết quả:
  - `searchPages=200`
  - `searchRecords=9,992`
  - `uniqueSearchRecords=9,992`
  - `notifyNos=5,787`
  - `listFetched=5,787`
  - `contractsFound=28,789`
  - `detailFetched=28,789`

## Smart-search luồng 2 gốc chưa filtered

- Endpoint:
  - `POST /o/egp-portal-contractor-selection-v2/services/smart/search?token=...`
- Payload chính:
  - `index=es-contractor-selection`
  - `type=es-notify-contractor`
  - `matchFields=notifyNo,bidName`
  - `statusForNotify=CNTTT`
  - `bidCloseDate.to=now`
- Ý nghĩa:
  - Đây là search metadata thông báo mời thầu/gói thầu.
  - Kết quả dùng để chia nhóm detail theo `bidForm`, không phải nguồn riêng chuyên contract.
- Dữ liệu hiện có:
  - `src/data/json/02-smart-search/raw/*.json`
- Kết quả raw chưa filtered:
  - Raw files: `200`
  - Raw rows: `10,000`
  - Unique `notifyNo`: `10,000`
  - Missing `notifyNo`: `0`
  - `statusForNotify=CNTTT`: `10,000`
- Sau filtered:
  - Filtered rows: `10,000`
  - Unique `notifyNo`: `10,000`
  - Missing `notifyNo`: `0`

## Chia theo bidForm của luồng 2

- `ttc-ldt.json`: `8,107`
  - `CGTT`: `2`
  - `CHCT`: `2,595`
  - `DTHC`: `12`
  - `DTRR`: `5,493`
  - `TVCN`: `5`
- `detail.json`: `1,887`
  - `CGTTRG`: `1,887`
- `ttc-vk-adb.json`: `6`
  - `KHAC`: `6`

## So sánh chính

- Cả hai đều gọi `smart/search`, nhưng khác `type`.
- Luồng 4 cũ:
  - `type=es-ct-contract`
  - Lấy dữ liệu hợp đồng.
  - `9,992` search record tạo ra `5,787 notifyNo`.
  - Từ `5,787 notifyNo` lấy được `28,789` contract detail.
- Luồng 2:
  - `type=es-notify-contractor`
  - Lấy metadata thông báo mời thầu.
  - `10,000` raw record tạo ra `10,000 notifyNo`.
  - Khi đem `10,000 notifyNo` đi hỏi Contract PO chỉ có `3,279` contract.

## Kết luận

- Chênh lệch không phải do filtered của luồng 2 làm mất dữ liệu, vì raw và filtered hiện đều là `10,000`.
- Chênh lệch đến từ nguồn search khác loại:
  - `es-ct-contract` là nguồn contract.
  - `es-notify-contractor` là nguồn thông báo/gói thầu.
- Muốn lấy Contract PO nhiều như cơ chế cũ nhưng vẫn giữ pipeline mới, cần cân nhắc thêm một nguồn input riêng từ `type=es-ct-contract`, hoặc hợp nhất hai nguồn:
  - metadata luồng 2 để lấy gói thầu;
  - contract smart-search để lấy các gói chắc chắn có contract.

## Xác minh

- Đã đọc log luồng 4 cũ.
- Đã đếm trực tiếp `200` raw JSON của luồng 2.
- Đây là tác vụ phân tích, không thay đổi code.
