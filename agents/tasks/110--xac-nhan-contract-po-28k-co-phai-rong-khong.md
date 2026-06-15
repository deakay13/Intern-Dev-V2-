# Xác nhận 28k Contract PO có phải dữ liệu rỗng không

## Mục tiêu

- Giải thích vì sao cơ chế cũ có `28,789` contract trong khi cơ chế mới chỉ có `3,279`.
- Xác nhận `28,789` có bao gồm response rỗng hay là contract có giá trị.

## Kết quả kiểm tra log

- Log cũ:
  - `src/data/log/contract-po-gzip-2026-06-06T18-07-08-634Z.log`
  - `notifyNos=5,787`
  - `listFetched=5,787`
  - `contractsFound=28,789`
  - `detailRecords=28,789`
  - `detailFetched=28,789`
  - `detailFailures=0`
- Log mới:
  - `src/data/log/contract-po-gzip-2026-06-06T23-01-36-357Z.log`
  - `notifyNos=10,000`
  - `listFetched=10,000`
  - `contractsFound=3,279`
  - `detailRecords=3,279`
  - `detailFetched=3,279`
  - `detailFailures=0`

## Kết luận

- `28,789` không phải response rỗng.
- `28,789` là số contract item lấy được từ endpoint list, sau đó đã gọi tiếp endpoint detail thành công.
- Response rỗng dạng `[]` chỉ được tính là một lần `listFetched`, không được cộng vào `contractsFound`.
- Vì vậy nếu một `notifyNo` trả về `[]`, nó không tạo detail và không làm tăng `detailFetched`.

## Giải thích chênh lệch

- Cơ chế cũ dùng smart-search riêng của luồng 4, nguồn này tạo ra `5,787 notifyNo` nhưng là tập có mật độ contract rất cao.
- Cơ chế mới dùng `filtered.json` của luồng 2, có `10,000 notifyNo` nhưng là tập metadata tổng quát, nhiều gói thầu không có Contract PO.
- Vì vậy cơ chế cũ ít `notifyNo` hơn nhưng nhiều contract hơn.

## Xác minh

- Đây là tác vụ phân tích log, không thay đổi code.
- Không chạy test vì không có thay đổi hành vi.
