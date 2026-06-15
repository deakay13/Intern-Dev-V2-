# Benchmark luồng 4 pipeline 4 request, delay 150ms

## Mục tiêu

- Xoá dữ liệu runtime JSON/GZIP cũ của luồng 4.
- Chạy thử luồng 4 ở mức cao:
  - `CONTRACT_PO_LIST_CONCURRENCY=4`
  - `CONTRACT_PO_DETAIL_CONCURRENCY=4`
  - `CONTRACT_PO_LIST_REQUEST_DELAY_MS=150`
  - `CONTRACT_PO_DETAIL_REQUEST_DELAY_MS=150`
- Kiểm tra luồng list/detail Contract PO có bị chặn, retry, cooldown hoặc lỗi ghi kết quả không.

## Việc đã thực hiện

- Xoá dữ liệu runtime trong `src/data/json/04-ho-so`:
  - Số file xoá: `13,283`
  - Dung lượng xoá: `141.26 MB`
- Sửa lỗi thiếu import `writeJson` trong `src/scan/fetchHoSoGzip.js`.
  - Lỗi này xuất hiện sau khi tải xong dữ liệu, tại bước ghi `manifest.json`.
  - Lỗi không phải do website chặn.
- Chạy lại lệnh:
  - `pnpm run scan:gzip:hoso`

## Kết quả chạy thành công

- Log runtime:
  - `src/data/log/contract-po-gzip-2026-06-06T23-01-36-357Z.log`
- Stdout:
  - `src/data/log/run-hoso-pipeline-4x150-20260607-060135.out.log`
- Manifest:
  - `src/data/json/04-ho-so/manifest.json`

## Thống kê dữ liệu

- Nguồn đọc:
  - `src/data/json/02-smart-search/clean/filtered.json`
- Số dòng nguồn: `10,000`
- Số `notifyNo` hợp lệ/duy nhất: `10,000`
- List Contract PO:
  - Tải thành công: `10,000`
  - Skip: `0`
  - Fail: `0`
- Detail Contract PO:
  - Contract tìm thấy từ list: `3,279`
  - Detail tải thành công: `3,279`
  - Skip: `0`
  - Fail: `0`
- File sinh ra:
  - `.gz`: `13,279` file, `16.49 MB`
  - `.json`: `5` file, `124.77 MB`

## Thời gian

- Bắt đầu: `2026-06-06T23:01:36.357Z`
- Kết thúc: `2026-06-06T23:27:42.675Z`
- Tổng thời gian: `26.105 phút`
- Tương đương: `1,566.318 giây`

## Đánh giá

- Cấu hình `4 request` và delay `150ms` cho cả list/detail chạy ổn trong lần thử này.
- Không thấy `retry`, `cooldown`, `ECONNRESET`, HTML block hoặc lỗi JSON trong lần chạy thành công.
- Detail chạy song song trong lúc list vẫn đang tải, đúng mục tiêu pipeline:
  - List tạo contract id tới đâu.
  - Detail nhận queue và tải tới đó.
- Tổng thời gian `26.105 phút` bị chi phối bởi `10,000` request list; detail chỉ có `3,279` bản ghi nên không phải nút nghẽn chính trong lần này.

## Xác minh

- Đã chạy test:
  - `npm test`
  - Kết quả: `47/47` test pass.
- Log kết thúc có trạng thái:
  - `RESULT job result {"status":"success", ...}`

## Rủi ro còn lại

- Đây là benchmark live, tốc độ có thể thay đổi theo mạng và mức chặn của website.
- Cấu hình `4/4 + 150ms` hiện ổn với dữ liệu hôm nay, nhưng vẫn nên giữ adaptive/cooldown để giảm tốc khi gặp block hoặc reset.
- Luồng 4 hiện tải và clean raw JSON luôn; bước import DB vẫn nên chạy sau khi toàn bộ clean JSON đã sẵn sàng.
