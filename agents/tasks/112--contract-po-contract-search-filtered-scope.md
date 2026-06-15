# Báo cáo task 112 - Luồng 4 lấy Contract PO theo phạm vi filtered của Luồng 2
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Chỉ áp dụng thay đổi cho Luồng 4 Hồ Sơ/Contract PO.
- Luồng 4 phải lấy được danh sách hợp đồng giống hướng smart-search contract cũ, nhưng chỉ giữ các gói thầu nằm trong `filtered.json` của Luồng 2.
- Không thay đổi payload, filter, hoặc cách chạy của Luồng 2.
- Giảm việc gọi `list-contract-for-po` cho các `notifyNo` không có hợp đồng.

## Thay đổi đã thực hiện

- Bổ sung cấu hình Luồng 4 trong `src/config/appConfig.js`:
  - `CONTRACT_PO_SOURCE_MODE=contract-search-filtered`.
  - Nhóm cấu hình `CONTRACT_PO_SEARCH_*` cho smart-search contract riêng của Luồng 4.
  - Thêm output folder `src/data/json/04-ho-so/contract-search/**`.
- Cập nhật `src/scan/fetchHoSoGzip.js`:
  - Thêm payload smart-search contract với `type=es-ct-contract`.
  - Dùng `matchFields = notifyNo, bidName, contractCode`.
  - Đọc `src/data/json/02-smart-search/clean/filtered.json` của Luồng 2 làm scope bắt buộc.
  - Tải contract-search gzip/raw, gom record contract, rồi chỉ giữ record có `notifyNo` nằm trong filtered scope.
  - Ghi file sạch `src/data/json/04-ho-so/contract-search/clean/contract-search.clean.json`.
  - Luồng list/detail Contract PO tiếp tục chạy từ tập record đã được scope này.
  - Thêm thống kê vào manifest/log: số record contract-search, số record match scope, số `notifyNo` match và số record ngoài scope bị loại.
- Cập nhật test `test/contractPoPayload.test.js`:
  - Kiểm tra payload smart-search contract.
  - Kiểm tra hàm lọc contract-search theo `notifyNo` của filtered scope.
- Cập nhật `.env.example`, `.env` và `README.md`:
  - Bổ sung biến cấu hình Luồng 4 mới.
  - Cập nhật mô tả luồng và folder output.

## Quyết định kiến trúc

- Chọn phương án `contract-search-filtered`:
  - Luồng 4 gọi smart-search contract riêng để tìm các gói thầu thật sự có contract.
  - Sau đó giao với `filtered.json` của Luồng 2 bằng `notifyNo`.
- Lý do:
  - Luồng 2 vẫn là nguồn quyết định phạm vi dữ liệu: `STATUS_FOR_NOTIFY=CNTTT`, `BID_CLOSE_DATE_TO=now` và các filter metadata hiện có.
  - Luồng 4 tránh gọi list/detail cho toàn bộ `notifyNo` trong filtered scope khi nhiều gói không có hợp đồng.
  - Vẫn có khả năng lấy đủ nhiều contract như cơ chế contract-search cũ, nhưng không bị trôi ra ngoài phạm vi Luồng 2.
- Đánh đổi:
  - Luồng 4 có thêm một pha tải smart-search contract trước khi list/detail.
  - Nếu smart-search contract trả thiếu hoặc phân trang chưa đủ, số contract vào list/detail cũng thiếu theo.
- Rủi ro còn lại:
  - Cần chạy live để xác nhận số lượng match thực tế với endpoint thật.
  - Nếu `CONTRACT_PO_FORCE_REFRESH=false`, gzip cũ có thể được tái dùng; muốn benchmark sạch thì cần xóa runtime data Luồng 4 hoặc bật force refresh.

## File đã thay đổi

- `src/config/appConfig.js`
- `src/scan/fetchHoSoGzip.js`
- `test/contractPoPayload.test.js`
- `.env.example`
- `.env`
- `README.md`

## Kiểm chứng

Đã chạy:

```powershell
npm test
```

Kết quả:

- 49 test pass.
- 0 test fail.

## Lệnh chạy liên quan

Luồng 4 sau thay đổi:

```powershell
npm run scan:gzip:hoso
```

Luồng đầy đủ vẫn giữ thứ tự:

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run scan:gzip:hoso
npm run db:preview:procurement -- all
npm run db:preview:contract-po
npm run db:setup
npm run db:import:procurement-preview -- all
npm run db:import:contract-po
```
