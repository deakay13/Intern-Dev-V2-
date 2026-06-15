# Báo cáo chuẩn hóa cấu trúc tải file HSMT giống gzip

## Mục tiêu

Điều chỉnh luồng tải file `Yêu cầu kỹ thuật` HSMT để có cấu trúc và cách tải giống các luồng tải gzip: tải xuống file tạm, rename khi hoàn tất, skip file đã có, retry khi lỗi tạm thời, có list/manifest/log rõ ràng.

## Thay đổi đã thực hiện

- Cập nhật `src/scan/downloadHsmtTechnicalFiles.js`:
  - Tải binary bằng stream thay vì `arrayBuffer()`.
  - Ghi vào `.tmp` trước, tải xong mới rename sang file chính.
  - Xóa `.tmp` nếu lỗi giữa chừng.
  - Skip file đã có khi `HSMT_FILE_DOWNLOAD_FORCE_REFRESH=false`.
  - Thêm retry theo `HSMT_MAX_ATTEMPTS` và `RETRY_DELAY_MS`.
  - Gắn runtime headers/cookie từ `runtime-token.json` khi tải.
- Cập nhật `src/config/appConfig.js`:
  - Thêm `OUTPUT_PATHS.hsmtFileDownloadDir`.
- Cập nhật `README.md`:
  - Ghi rõ output `files/download/**`.

## Cấu trúc output mới

```text
src/data/json/05-hsmt/files/
  technical-requirement-files.json
  technical-requirement-files-manifest.json
  download/
    detail/
      {notifyNo}/
        {safeFileName}__{fileId}.{ext}
    ttc-ldt/
      {notifyNo}/
        {safeFileName}__{fileId}.{ext}
```

## Kết quả kiểm thử tải

Đã chạy tải thử:

```powershell
npm run scan:gzip:hsmt:files -- --limit=1
```

Kết quả:

- Downloaded: 1.
- Failed: 0.
- File được lưu dưới `src/data/json/05-hsmt/files/download/...`.

## Kết quả dry-run

```powershell
npm run scan:gzip:hsmt:files -- --dry-run
```

- Tổng file có thể tải: 1094.
- `detail`: 152 file.
- `ttc-ldt`: 942 file.
- Manifest có `downloadDir = src/data/json/05-hsmt/files/download`.

## Kiểm chứng

- `node --check src/scan/downloadHsmtTechnicalFiles.js`: pass.
- `npm run scan:gzip:hsmt:files -- --limit=1`: pass.
- `npm run scan:gzip:hsmt:files -- --dry-run`: pass.
- `npm test`: pass 59/59.

## Rủi ro còn lại

- Endpoint download cần cookie/session hợp lệ trong `runtime-token.json`; nếu hết phiên sẽ trả `403`.
- Chưa tải toàn bộ 1094 file trong lần này, mới xác nhận cơ chế bằng `--limit=1`.
