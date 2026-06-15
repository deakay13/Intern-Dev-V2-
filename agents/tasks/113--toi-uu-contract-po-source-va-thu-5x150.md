# Báo cáo task 113 - Tối ưu Contract PO source và chạy thử 5x150

## Mục tiêu

- Xóa runtime gzip/json của Luồng 2 và Luồng 4 để chạy thử sạch.
- Gộp pha `contract-search` vào Luồng 2 để Luồng 4 không cần tải smart-search contract lại.
- Luồng 4 chỉ đọc `contract-source.json`, rồi chạy `list-contract-for-po` và `detail-by-id-for-po`.
- Thử tăng Luồng 4 list/detail lên `5 request` và delay `150ms`.

## Thay đổi đã thực hiện

- Thêm `src/scan/contractPoSource.js`:
  - Tải smart-search contract `type=es-ct-contract`.
  - Chỉ lưu `.gz` khi server trả `content-encoding: gzip`.
  - Giao contract-search với `filtered.json` theo `notifyNo`.
  - Ghi `src/data/json/02-smart-search/contract-search/clean/contract-source.json`.
- Cập nhật `src/scan/fetchBulkGzip.js`:
  - Sau khi tạo `filtered.json` và 3 file input detail, Luồng 2 chạy thêm contract-search source.
  - Summary/log Luồng 2 có thêm thống kê `contractPoSource`.
- Cập nhật `src/scan/fetchHoSoGzip.js`:
  - Luồng 4 không còn tự gọi smart-search contract.
  - Luồng 4 đọc `contract-source.json` do Luồng 2 tạo, rồi chạy list/detail.
- Cập nhật cấu hình:
  - `CONTRACT_PO_LIST_CONCURRENCY=5`.
  - `CONTRACT_PO_DETAIL_CONCURRENCY=5`.
  - `CONTRACT_PO_LIST_REQUEST_DELAY_MS=150`.
  - `CONTRACT_PO_DETAIL_REQUEST_DELAY_MS=150`.
  - Bỏ cấu hình `CONTRACT_PO_SEARCH_*` khỏi `.env` và `.env.example`.
- Cập nhật `README.md` và test path runtime.

## Ghi chú thử nghiệm

- Lần đầu thử cho contract-search dùng chung `CONCURRENCY=10` của metadata smart-search.
- Kết quả: contract-search bị timeout lặp ở khoảng page 44-53.
- Đã dừng job nền và điều chỉnh contract-search vẫn nằm trong Luồng 2, nhưng dùng throttle Contract PO:
  - `CONTRACT_PO_CONCURRENCY=4`.
  - `CONTRACT_PO_REQUEST_DELAY_MS=150`.
- Lý do: endpoint contract-search nhạy hơn metadata smart-search; dùng `10 request` cùng lúc không ổn định.

## Kết quả chạy sạch

Đã xóa:

- `src/data/json/02-smart-search`
- `src/data/json/04-ho-so`

Đã chạy:

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:hoso
```

### Luồng 2 - Smart-search metadata + contract-search source

- Log: `src/data/log/bulk-gzip-2026-06-07T07-00-12-767Z.log`
- Trạng thái: success.
- Thời gian: `53.141 giây`, tương đương `0.886 phút`.
- Metadata smart-search:
  - Page tải: `200/200`.
  - Records: `10000`.
  - `ttc-ldt`: `8104`.
  - `detail`: `1890`.
  - `ttc-vk-adb`: `6`.
- Contract-search source:
  - Page tải: `200/200`.
  - Concurrency: `4`.
  - Delay: `150ms`.
  - Contract-search records: `10000`.
  - Usable records: `9992`.
  - Unique `notifyNo` từ contract-search: `5794`.
  - Match với `filtered.json`: `1303 notifyNo`.
  - Matched contract-search records: `1812`.
  - Selected source records ghi ra file: `3115`.
  - Output: `src/data/json/02-smart-search/contract-search/clean/contract-source.json`.

### Luồng 4 - Contract PO list/detail

- Log: `src/data/log/contract-po-gzip-2026-06-07T07-02-27-832Z.log`
- Manifest: `src/data/json/04-ho-so/manifest.json`
- Trạng thái: success.
- Thời gian: `295.752 giây`, tương đương `4.929 phút`.
- Cấu hình:
  - List concurrency: `5`.
  - Detail concurrency: `5`.
  - List delay: `150ms`.
  - Detail delay: `150ms`.
- Kết quả:
  - Source records: `3115`.
  - Unique source `notifyNo`: `1303`.
  - List fetched: `1303`.
  - List failures: `0`.
  - Contracts found: `1896`.
  - Detail fetched: `1896`.
  - Detail failures: `0`.
  - Retry/block trong log: `0`.

## Kiểm chứng

Đã chạy:

```powershell
npm test
```

Kết quả:

- `49/49` test pass.
- Không còn process Node/NPM nền sau khi Luồng 4 hoàn tất.

## Đánh giá

- Cấu trúc mới tốt hơn cấu trúc trước vì Luồng 4 không còn tự chạy contract-search.
- Contract-search đã được đưa về Luồng 2, cùng khu vực output `02-smart-search`, đúng vai trò tạo nguồn đầu vào.
- `5/150ms` cho list/detail Luồng 4 chạy ổn trong lần thử này, không có retry/block.
- Không nên cho contract-search chạy `CONCURRENCY=10` như metadata smart-search, vì đã gặp timeout lặp.

## Rủi ro còn lại

- Đây là một lần chạy live thành công; các lần khác vẫn có thể bị ảnh hưởng bởi mạng hoặc rate limit từ web.
- Có thể thử tăng list/detail lên `6/150ms` sau, nhưng nên giữ contract-search ở `4/150ms` trước vì endpoint này vừa chứng minh nhạy hơn.
