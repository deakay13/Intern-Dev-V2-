# Đổi Luồng 4 đọc nguồn từ Luồng 2

## Mục tiêu

Luồng 4 Hồ Sơ/Contract PO không được tự gọi lại smart-search riêng nữa. Luồng này phải dựa trên metadata đã được Luồng 2 tạo ra trong:

```text
src/data/json/02-smart-search/clean/filtered.json
```

Sau đó Luồng 4 chỉ gọi 2 endpoint Contract PO:

- `list-contract-for-po?token=`
- `detail-by-id-for-po?token=`

## Thay đổi đã thực hiện

- Sửa `src/scan/fetchHoSoGzip.js`:
  - Bỏ luồng smart-search riêng `es-ct-contract`.
  - Bỏ tạo output `src/data/json/04-ho-so/smart-search/**`.
  - Thêm bước đọc nguồn từ `OUTPUT_PATHS.filteredOutputFile`.
  - Nếu thiếu `filtered.json`, job báo lỗi rõ: cần chạy `npm run scan:gzip:bulk` trước.
  - Normalize record nguồn bằng `notifyNo` và các field hợp đồng/ngữ cảnh cần cho Contract PO.
  - Manifest/log giờ ghi `sourceFile` thay vì `searchGzipDir/searchRawDir/searchCleanDir`.
  - Bỏ reuse nguyên file `contract-po-list.clean.json` cũ để tránh dùng dữ liệu list stale không khớp lần chạy Luồng 2 mới. Gzip list/detail hợp lệ vẫn có thể được dùng lại theo từng file khi `CONTRACT_PO_FORCE_REFRESH=false`.

- Sửa `src/scan/extractHoSoGzip.js`:
  - Recovery offline cũng đọc source records từ `filtered.json` của Luồng 2.
  - Không còn phụ thuộc `04-ho-so/smart-search/clean/contracts.clean.json`.

- Sửa `src/config/appConfig.js`:
  - Bỏ các path `contractPoSearchGzipDir`, `contractPoSearchRawDir`, `contractPoSearchCleanDir`.
  - Bỏ cấu hình page riêng của Contract PO vì Luồng 4 không còn tự scan smart-search.

- Sửa `test/contractPoPayload.test.js`:
  - Bỏ test payload smart-search Contract PO cũ.
  - Thêm test normalize source records từ output Luồng 2.

- Sửa `test/runtimeOutputPaths.test.js`:
  - Bỏ assert folder `04-ho-so/smart-search/**`.

- Cập nhật `README.md`:
  - Luồng chính ghi rõ Luồng 4 đọc metadata từ Luồng 2.
  - Script `scan:gzip:hoso` ghi rõ không gọi lại smart-search.
  - Folder output bỏ `04-ho-so/smart-search/**`.
  - Cấu hình bỏ `CONTRACT_PO_PAGE_*`.

## Luồng sau khi sửa

```text
Luồng 1: auth:token
  -> src/data/json/01-auth/runtime-token.json

Luồng 2: scan:gzip:bulk
  -> gọi smart/search
  -> src/data/json/02-smart-search/clean/filtered.json

Luồng 4: scan:gzip:hoso
  -> đọc filtered.json từ Luồng 2
  -> lấy notifyNo để gọi list-contract-for-po
  -> lấy contract id để gọi detail-by-id-for-po
  -> ghi list/detail gzip và raw/clean Contract PO
```

## Xác minh

Đã chạy:

```powershell
npm test
```

Kết quả:

- 47 test pass.
- 0 test fail.

## Rủi ro còn lại

- Chưa chạy live lại `npm run scan:gzip:hoso` sau khi đổi luồng, vì lệnh này có thể tải rất nhiều Contract PO detail. Cần chạy benchmark riêng nếu muốn đo lại thời gian mới.
- Nếu `filtered.json` của Luồng 2 là dữ liệu incremental cũ, Luồng 4 sẽ dựa đúng trên nội dung hiện có của file đó. Muốn chạy hoàn toàn fresh thì cần xoá runtime data rồi chạy lại từ Luồng 1 đến Luồng 4.
