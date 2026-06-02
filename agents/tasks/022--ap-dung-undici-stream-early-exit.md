# Áp dụng undici, stream decode và early exit

## Mục tiêu

- Xoá dữ liệu runtime `.json` và `.gz` cũ.
- Áp dụng các phần trong kế hoạch cuối:
  - Phần 1: `undici.Pool` cho HTTP request.
  - Phần 3: stream decode gzip bằng `zlib.createGunzip()`/decoder stream.
  - Phần 4: early exit metadata có kiểm soát.
- Không áp dụng phần 2 stream tải PDF/Word/RAR trong lần này; phần đó để sau khi cần tải tài liệu nặng.
- Chạy lại đủ luồng:
  - Auth.
  - Bulk.
  - Detail.
  - Extract.

## Lệnh đã chạy

- Kiểm tra process scan/gzip:
  - `Get-CimInstance Win32_Process ...`
- Xoá runtime `.json` và `.gz`:
  - Xoá `10209` file trong `src/data`.
- Cài dependency:
  - `pnpm add undici`
- Kiểm tra cú pháp:
  - `node --check src/scan/gzipSupport.js`
  - `node --check src/scan/fetchBulkGzip.js`
- Chạy test:
  - `npm test`
- Chạy full flow:
  - `pnpm run auth:token`
  - `pnpm run scan:gzip:bulk`
  - `pnpm run scan:gzip:details`
  - `pnpm run scan:gzip:extract`

## Thay đổi code

- `src/scan/gzipSupport.js`:
  - Thay `http/https.request` bằng `undici.Pool`.
  - Tạo pool theo `origin` để tái sử dụng connection.
  - Thu body response theo chunk.
  - Giải nén response theo stream dựa trên `content-encoding`.
  - Trả thêm `decodedBuffer` để caller không cần giải nén lại từ raw buffer.

- `src/scan/fetchBulkGzip.js`:
  - Dùng `response.decodedBuffer` nếu có.
  - Thêm early exit cho bulk khi có dữ liệu cũ trong `filtered.json`.
  - Early exit chỉ có hiệu lực khi:
    - `SCAN_EARLY_EXIT_ON_EXISTING=true`.
    - `MERGE_MODE=incremental`.
    - Có ID cũ để đối chiếu.
  - Fresh run không có dữ liệu cũ thì vẫn tải đủ page.

- `src/scan/fetchDetailGzip.js`:
  - Dùng `response.decodedBuffer` nếu có.

- `src/config/appConfig.js`:
  - Thêm `earlyExitOnExisting`.

- `.env` và `.env.example`:
  - Thêm `SCAN_EARLY_EXIT_ON_EXISTING=true`.

- `package.json`:
  - Thêm dependency `undici`.

- `README.md`:
  - Ghi lại `undici.Pool`, stream decode và `SCAN_EARLY_EXIT_ON_EXISTING`.

## Kết quả test

- `npm test`: pass.
- Tổng: `7/7` test pass.

## Kết quả full flow sau thay đổi

- Auth:
  - Thành công.

- Bulk:
  - Log: `src/data/log/bulk-gzip-2026-05-31T10-19-43-055Z.log`.
  - Records: `10000`.
  - Pages fetched: `200`.
  - Early exit: `null` vì fresh run không có dữ liệu cũ.
  - Thời gian: `20.280 giây`.
  - Nhóm:
    - `ttc-ldt`: `8088`.
    - `detail`: `1908`.
    - `ttc-vk-adb`: `4`.

- Detail:
  - Log: `src/data/log/detail-gzip-2026-05-31T10-20-36-054Z.log`.
  - Rows: `10000`.
  - Fetched: `10000`.
  - Skipped: `0`.
  - Failed: `0`.
  - Thời gian: `20.311 phút`.
  - Nhóm:
    - `ttc-ldt`: `8088`, failed `0`.
    - `detail`: `1908`, failed `0`.
    - `ttc-vk-adb`: `4`, failed `0`.

- Extract:
  - Log: `src/data/log/detail-extract-2026-05-31T10-42-47-314Z.log`.
  - Records: `10000`.
  - Thời gian: `6.538 giây`.
  - Output:
    - `src/data/json/detail/extracted/filtered.json`: `10000`.
    - `src/data/json/detail/extracted/by-group/ttc-ldt.json`: `8088`.
    - `src/data/json/detail/extracted/by-group/detail.json`: `1908`.
    - `src/data/json/detail/extracted/by-group/ttc-vk-adb.json`: `4`.

## Đánh giá so với baseline trước đó

- Baseline detail full fresh trước khi áp dụng `undici`:
  - `20.056 phút`.
- Sau khi áp dụng `undici` và stream decode:
  - `20.311 phút`.
- Chênh lệch:
  - Chậm hơn khoảng `0.255 phút`, tương đương khoảng `15.3 giây`.
  - Đây là mức rất nhỏ, có thể do biến động endpoint/mạng.

- Kết luận:
  - `undici.Pool` và stream decode chạy ổn, không làm hỏng output.
  - Chưa chứng minh nhanh hơn detail trong lần đo này.
  - Lợi ích chính hiện tại là kiến trúc HTTP tốt hơn và sẵn sàng mở rộng.
  - Nút nghẽn detail vẫn có khả năng nằm ở endpoint/rate limit.

## Rủi ro còn lại

- Early exit chưa được chứng minh bằng fresh run vì không có dữ liệu cũ để kích hoạt.
- Cần một lần chạy incremental có `filtered.json` cũ để đo early exit thật sự.
- `undici.Pool` thêm dependency mới, cần giữ `package.json` và lockfile đồng bộ.
- Stream tải PDF/Word/RAR chưa áp dụng; sẽ làm sau nếu bước tải tài liệu nặng được triển khai.

## Verification thêm

- Đã kiểm tra không còn process scan/gzip chạy sau khi hoàn tất.
- Đã kiểm tra số file `.gz` theo group:
  - `ttc-ldt`: `8088`.
  - `detail`: `1908`.
  - `ttc-vk-adb`: `4`.
- Đã kiểm tra số record trong JSON giải nén:
  - Tổng: `10000`.
