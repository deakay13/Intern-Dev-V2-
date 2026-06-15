# Báo cáo chia chunk danh sách tải file HSMT

## Mục tiêu

Áp dụng cách chia chunk danh sách file cho luồng tải file `Yêu cầu kỹ thuật` HSMT, tương tự cách quản lý lô ở các luồng gzip/search. Chunk ở đây là chia danh sách file thành lô, không chia nhỏ binary file.

## Thay đổi đã thực hiện

- Thêm cấu hình:
  - `HSMT_FILE_DOWNLOAD_CHUNK_SIZE`
  - `OUTPUT_PATHS.hsmtFileChunkDir`
- Cập nhật `src/scan/downloadHsmtTechnicalFiles.js`:
  - Chia danh sách file thành chunk theo `HSMT_FILE_DOWNLOAD_CHUNK_SIZE`.
  - Ghi từng chunk ra `src/data/json/05-hsmt/files/chunks/chunk-xxxx.json`.
  - Tải tuần tự theo chunk.
  - Trong mỗi chunk tải song song theo `HSMT_FILE_DOWNLOAD_CONCURRENCY`.
  - Manifest ghi trạng thái từng chunk: `downloaded`, `skipped`, `failed`.
- Cập nhật:
  - `.env.example`
  - `README.md`

## Cấu trúc output

```text
src/data/json/05-hsmt/files/
  technical-requirement-files.json
  technical-requirement-files-manifest.json
  chunks/
    chunk-0001.json
    chunk-0002.json
    ...
  download/
    detail/
      {notifyNo}/
        {safeFileName}__{fileId}.{ext}
    ttc-ldt/
      {notifyNo}/
        {safeFileName}__{fileId}.{ext}
```

## Kết quả dry-run

- Tổng file: 1094.
- Chunk size: 100.
- Tổng chunk: 11.
- `chunk-0001` đến `chunk-0010`: mỗi chunk 100 file.
- `chunk-0011`: 94 file.

## Kết quả tải thử

Đã chạy:

```powershell
npm run scan:gzip:hsmt:files -- --limit=3
```

Kết quả:

- Downloaded: 2.
- Skipped: 1.
- Failed: 0.
- Chunk 0 ghi đúng summary theo file đã xử lý.

## Kiểm chứng

- `node --check src/scan/downloadHsmtTechnicalFiles.js`: pass.
- `npm run scan:gzip:hsmt:files -- --dry-run`: pass.
- `npm run scan:gzip:hsmt:files -- --limit=3`: pass.
- `npm test`: pass 59/59.

## Rủi ro còn lại

- Nếu session trong `runtime-token.json` hết hạn, tải file sẽ trả `403`.
- Chưa tải toàn bộ 1094 file trong lượt này; mới tải thử theo chunk với `--limit=3`.
