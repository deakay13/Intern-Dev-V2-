# Báo cáo task 034 - Cập nhật README và rà soát kiến trúc

## Mục tiêu

- Viết lại README theo đúng hệ thống hiện tại.
- Kiểm tra và dọn các phần dư sau khi bỏ luồng extract riêng.
- Đảm bảo code không lệch các nguyên tắc module boundary, SOLID và design pattern đã thống nhất trong `AGENTS.md`.

## Thay đổi đã thực hiện

- Viết lại toàn bộ `README.md`:
  - Xóa các phần cũ không còn tồn tại trong repo như cron pipeline, DB import, HSMT/YCKT, scraper legacy.
  - Mô tả đúng 3 lệnh chính:
    - `npm run auth:token`
    - `npm run scan:gzip:bulk`
    - `npm run scan:gzip:details`
  - Mô tả rõ output runtime trong `src/data/json/**` và log trong `src/data/log/**`.
  - Mô tả cơ chế vừa tải gzip vừa giải nén ở bulk và detail.
  - Ghi rõ không còn bước `scan:gzip:extract` riêng.
  - Ghi lại trách nhiệm từng module và nguyên tắc thiết kế.

- Cập nhật `src/auth/getRuntimeToken.js`:
  - Bỏ đọc `process.env.RUNTIME_TOKEN_FILE` trực tiếp trong module auth.
  - Module auth dùng path từ `appConfig.js`, đúng nguyên tắc config tập trung.

- Cập nhật `src/config/appConfig.js`:
  - Thêm guard `toMergeMode` để `MERGE_MODE` chỉ nhận `incremental` hoặc `replace`.
  - Nếu cấu hình sai, fallback về `incremental` thay vì để hành vi mập mờ.

- Cập nhật `src/scan/fetchBulkGzip.js`:
  - Tách helper `fetchPageIntoCache` để bỏ duplicate logic fetch page trong 2 nhánh concurrency.
  - Giữ cơ chế dùng records đã giải nén trong RAM trước, chỉ fallback đọc gzip từ disk khi cần resume.

## Rà soát kiến trúc

- Config:
  - Chỉ còn `src/config/appConfig.js` đọc `process.env`.
  - Các module tính năng nhận config qua import từ `appConfig.js`.

- Source-system interaction:
  - `fetchBulkGzip.js` chỉ xử lý smart-search, metadata, merge và chia input detail.
  - `fetchDetailGzip.js` chỉ xử lý detail endpoint, gzip detail và raw JSON group.
  - Không trộn SQL/DB/persistence ngoài raw file vào scan/detail modules.

- Mapping:
  - Mapping `bidForm` sang nhóm API nằm tập trung trong `detailApiGroups.js`.
  - Không còn tách group ad hoc theo từng `bidForm` trong bulk.

- Shared infrastructure:
  - HTTP `undici.Pool`, gzip decode, concurrency Bottleneck, delay, atomic write nằm trong `gzipSupport.js`.
  - Log runtime nằm trong `src/logging/jobLogFile.js`.

- Runtime artifacts:
  - README ghi rõ runtime data nằm trong `src/data/**`.
  - Không có code mới ghi runtime ra ngoài workspace.

## Kiểm chứng

- Đã kiểm tra không còn nội dung README stale bằng tìm kiếm các từ khóa:
  - `job:pipeline`
  - `HSMT`
  - `scraper`
  - `scan:gzip:extract`
  - `DETAIL_EXTRACT_CHUNK_SIZE`
  - `extractDetailGzip`
  - `detailExtractChunkSize`

- Đã kiểm tra `process.env`:
  - Chỉ còn trong `src/config/appConfig.js`.

- Đã chạy syntax check toàn bộ file JS trong `src` và `test`:

```powershell
Get-ChildItem src,test -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
```

- Đã chạy test:

```powershell
npm test
```

- Kết quả:
  - 7 test pass.
  - 0 test fail.

## Rủi ro còn lại

- Chưa chạy live endpoint trong task này để tránh gọi mạng thật khi mục tiêu là dọn code/docs.
- Các file runtime đã bị xóa ở task trước, nên muốn chạy thật cần chạy lại từ `npm run auth:token`.
- Trong `git status` vẫn có nhiều file untracked/modified từ các task trước vì đây là chuỗi thay đổi lớn chưa commit; task này không revert các thay đổi đó.
