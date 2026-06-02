# Báo cáo task 031 - Xóa bước extract riêng và dọn runtime data

## Mục tiêu

- Bỏ bước `scan:gzip:extract` khỏi luồng vận hành.
- Giữ luồng chính chỉ còn 3 lệnh:
  - `npm run auth:token`
  - `npm run scan:gzip:bulk`
  - `npm run scan:gzip:details`
- Xóa dữ liệu runtime `.json` và `.gz` trong `src/data/json` để chạy lại từ đầu.

## Thay đổi đã thực hiện

- Cập nhật `package.json`:
  - Xóa script `scan:gzip:extract`.

- Xóa file `src/scan/extractDetailGzip.js`:
  - Không còn bước rebuild/extract riêng.

- Cập nhật `src/config/appConfig.js`:
  - Xóa cấu hình `detailExtractChunkSize`.

- Cập nhật `.env` và `.env.example`:
  - Xóa `DETAIL_EXTRACT_CHUNK_SIZE`.

- Cập nhật `README.md`:
  - Xóa mô tả lệnh `npm run scan:gzip:extract`.
  - Giữ mô tả `npm run scan:gzip:details` là bước vừa tải gzip vừa giải nén và ghi 3 file JSON theo nhóm.

- Cập nhật `test/mergeIncrementalRecords.test.js`:
  - Xóa import/test phụ thuộc vào file extract đã bỏ.

- Dọn dữ liệu runtime:
  - Đã xóa toàn bộ file `*.json` và `*.gz` dưới `src/data/json`.

## Luồng hiện tại

- `npm run auth:token`
  - Lấy runtime token và lưu lại token mới.

- `npm run scan:gzip:bulk`
  - Tải bulk gzip.
  - Tạo metadata/filter.
  - Tách 3 file input theo nhóm API detail.

- `npm run scan:gzip:details`
  - Đọc 3 file input.
  - Tải gzip detail.
  - Giải nén ngay trong lúc tải.
  - Ghi 3 file JSON extracted theo nhóm.

## Kiểm chứng

- Đã kiểm tra không còn reference tới:
  - `scan:gzip:extract`
  - `DETAIL_EXTRACT_CHUNK_SIZE`
  - `extractDetailGzip`
  - `detailExtractChunkSize`

- Đã chạy:

```powershell
node --check src/scan/fetchDetailGzip.js
npm test
```

- Kết quả:
  - 7 test pass.
  - 0 test fail.

- Đã kiểm tra lại `src/data/json` sau khi xóa:
  - Không còn file runtime trong thư mục này.

## Rủi ro còn lại

- Sau khi xóa runtime data, cần chạy lại `npm run auth:token` trước vì token cũ trong `src/data/json/auth/runtime-token.json` cũng đã bị xóa.
- Luồng detail hiện vừa tải vừa ghi JSON theo thứ tự request hoàn tất. Nếu cần giữ đúng thứ tự input tuyệt đối, cần thêm cơ chế flush theo index.
