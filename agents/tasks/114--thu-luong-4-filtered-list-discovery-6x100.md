# Báo cáo task 114 - Thử Luồng 4 filtered-list-discovery ở 6x100

## Mục tiêu

- Đổi Luồng 4 sang cách lấy hợp đồng đầy đủ trong phạm vi `filtered.json` của Luồng 2.
- Tăng cấu hình Contract PO list/detail từ `5 request / 150ms` lên `6 request / 100ms`.
- Xóa runtime gzip/json cũ trước khi chạy lại.
- Nếu Luồng 4 bị chặn, dừng job và báo cáo ngay.

## Quyết định kiến trúc

- Chọn cơ chế `filtered-list-discovery`:
  - Luồng 2 vẫn giữ payload smart-search gốc để tạo `filtered.json`.
  - Luồng 2.2 đọc `filtered.json`, gọi `list-contract-for-po` cho từng `notifyNo`.
  - List rỗng được bỏ qua.
  - List có hợp đồng được gom thành `contract-list-source.json`.
  - Luồng 4 chỉ tải `detail-by-id-for-po` cho các contract đã phát hiện.
- Lý do:
  - Không lấy hợp đồng ngoài phạm vi gói thầu đã lọc của Luồng 2.
  - Không import hoặc clean DB ở bước tải gzip.
  - Không lưu `.gz` giả khi response không phải gzip.
- Trade-off:
  - Đầy đủ và đúng scope hơn cách contract-search cũ, nhưng chậm hơn vì phải kiểm tra đủ `10,000 notifyNo`.
- Rủi ro còn lại:
  - Đây là thử nghiệm live, tốc độ vẫn phụ thuộc mạng và rate limit của website.
  - Cấu hình `6/100ms` chạy ổn trong lần này, nhưng vẫn cần theo dõi thêm nếu chạy nhiều lần liên tiếp.

## Thay đổi đã thực hiện

- `src/config/appConfig.js`
  - Thêm output cho contract-list discovery trong `02-smart-search`.
  - Đặt mặc định `CONTRACT_PO_SOURCE_MODE=filtered-list-discovery`.
- `.env` và `.env.example`
  - `CONTRACT_PO_CONCURRENCY=6`.
  - `CONTRACT_PO_REQUEST_DELAY_MS=100`.
  - `CONTRACT_PO_LIST_CONCURRENCY=6`.
  - `CONTRACT_PO_DETAIL_CONCURRENCY=6`.
  - `CONTRACT_PO_LIST_REQUEST_DELAY_MS=100`.
  - `CONTRACT_PO_DETAIL_REQUEST_DELAY_MS=100`.
- `src/scan/contractPoSource.js`
  - Bổ sung luồng đọc `filtered.json` rồi gọi `list-contract-for-po` theo `notifyNo`.
  - Chỉ giữ các list có contract.
  - Ghi `src/data/json/02-smart-search/contract-list/clean/contract-list-source.json`.
- `src/scan/fetchHoSoGzip.js`
  - Khi source mode là `filtered-list-discovery`, Luồng 4 chạy detail-only từ `contract-list-source.json`.
  - Không gọi lại list trong Luồng 4.
- `README.md`
  - Cập nhật sơ đồ và cấu hình Luồng 2.2/Luồng 4.
- Test đã cập nhật:
  - `test/contractPoPayload.test.js`.
  - `test/runtimeOutputPaths.test.js`.

## Dữ liệu đã xóa trước khi chạy

- Xóa sạch trước lần chạy Luồng 2 + 2.2:
  - `src/data/json/02-smart-search`.
  - `src/data/json/04-ho-so`.
- Do có hai tiến trình Luồng 4 bị khởi động trùng trong lúc thử, đã dừng cả hai tiến trình và xóa lại riêng:
  - `src/data/json/04-ho-so`.
- Sau đó chạy lại đúng một tiến trình Luồng 4 sạch.

## Lệnh đã chạy

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:hoso
npm test
```

## Kết quả Luồng 2 và Luồng 2.2

- Log: `src/data/log/bulk-gzip-2026-06-07T08-20-46-021Z.log`.
- Trạng thái: success.
- Thời gian: `1022.635 giây`, tương đương `17.044 phút`.
- Metadata smart-search:
  - Page tải: `200/200`.
  - Records: `10000`.
  - `ttc-ldt`: `8104`.
  - `detail`: `1890`.
  - `ttc-vk-adb`: `6`.
- Contract list discovery:
  - Source rows từ `filtered.json`: `10000`.
  - `notifyNo` cần kiểm tra: `10000`.
  - List fetched: `10000`.
  - List failures: `0`.
  - List rỗng: `7755`.
  - Contracts found: `3280`.
  - Unique contracts: `3280`.
  - Concurrency: `6`.
  - Delay: `100ms`.
- Output chính:
  - `src/data/json/02-smart-search/contract-list/clean/contract-list-source.json`.

## Kết quả Luồng 4

- Log: `src/data/log/contract-po-gzip-2026-06-07T08-44-43-774Z.log`.
- Manifest: `src/data/json/04-ho-so/manifest.json`.
- Trạng thái: success.
- Thời gian: `350.311 giây`, tương đương `5.839 phút`.
- Cấu hình:
  - Source mode: `filtered-list-discovery`.
  - List concurrency: `6`.
  - Detail concurrency: `6`.
  - List delay: `100ms`.
  - Detail delay: `100ms`.
- Kết quả:
  - Source records: `3280`.
  - Contract detail records: `3280`.
  - Detail fetched: `3280`.
  - Detail skipped: `0`.
  - Detail failures: `0`.
  - File gzip detail: `3280`.
  - Retry/block/cooldown trong log: `0`.

## Tổng thời gian phần tải gzip thử nghiệm

- Luồng 2 + 2.2: `17.044 phút`.
- Luồng 4 detail-only: `5.839 phút`.
- Tổng: `22.883 phút`.

## So sánh với lần 5x150 trước

- Lần `5x150` trước:
  - Tổng khoảng `5.815 phút`.
  - Luồng 4 tải `1896` detail.
  - Nguồn contract đến từ contract-search đã giao với `filtered.json`, nên phạm vi hẹp hơn.
- Lần `6x100` này:
  - Tổng khoảng `22.883 phút`.
  - Luồng 2.2 kiểm tra đủ `10000 notifyNo` bằng `list-contract-for-po`.
  - Luồng 4 tải `3280` detail.
- Đánh giá:
  - Lần mới chậm hơn vì kiểm tra đầy đủ hơn.
  - Tốc độ detail riêng của Luồng 4 vẫn tốt: `3280` detail trong `5.839 phút`.
  - Không bị chặn ở `6/100ms` trong lần chạy này.

## Kiểm chứng

Đã chạy:

```powershell
npm test
```

Kết quả:

- `50/50` test pass.
- Không còn tiến trình `scan:gzip:hoso` sau khi Luồng 4 hoàn tất.

