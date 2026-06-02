# Báo cáo task 039 - Quay lại cấu trúc tải gzip rồi extract riêng

## Mục tiêu

- Quay lại cấu trúc cũ nhanh hơn theo log tốt nhất:
  - `scan:gzip:details` chỉ tải và lưu raw detail gzip.
  - `scan:gzip:extract` giải nén sau khi toàn bộ gzip đã tải xong.
- Xóa runtime JSON/GZ để chạy lại fresh theo cấu trúc này.

## Thay đổi đã thực hiện

- Cập nhật `src/scan/fetchDetailGzip.js`:
  - Bỏ pipeline queue trong detail download.
  - Bỏ append JSON extracted trong lúc tải detail.
  - Bỏ manifest extracted khỏi detail job.
  - Detail job chỉ tải response, validate JSON và lưu `.gz`.

- Khôi phục `src/scan/extractDetailGzip.js`:
  - Đọc gzip đã tải theo 3 group.
  - Giải nén theo chunk `DETAIL_EXTRACT_CHUNK_SIZE`.
  - Ghi 3 file JSON group và `manifest.json`.

- Cập nhật `package.json`:
  - Thêm lại script `scan:gzip:extract`.

- Cập nhật `.env` và `.env.example`:
  - Thêm lại `DETAIL_EXTRACT_CHUNK_SIZE=500`.

- Viết lại `README.md`:
  - Luồng chính gồm 4 bước:
    - `npm run auth:token`
    - `npm run scan:gzip:bulk`
    - `npm run scan:gzip:details`
    - `npm run scan:gzip:extract`
  - Ghi rõ lý do chọn lại: ưu tiên tốc độ tải gzip, extract riêng sau đó.

- Dọn runtime data:
  - Xóa toàn bộ `*.json` và `*.gz` dưới `src/data/json`.

## Kiểm chứng

- Đã chạy:

```powershell
node --check src/scan/fetchDetailGzip.js
node --check src/scan/extractDetailGzip.js
npm test
```

- Kết quả:
  - 7 test pass.
  - 0 test fail.

## Lệnh chạy lại

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run scan:gzip:extract
```

## Rủi ro còn lại

- Chưa benchmark live lại sau khi quay về cấu trúc này.
- Nếu muốn so sánh công bằng với mốc `20.376 phút`, cần chạy fresh đủ 4 bước và đọc log mới nhất.
