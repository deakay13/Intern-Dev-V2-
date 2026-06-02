# Báo cáo task 029 - Giải nén detail gzip theo stream và gộp theo nhóm

## Mục tiêu

- Sau khi tải xong gzip detail của 3 nhóm API, giải nén theo từng chunk và ghi dần vào một file JSON gộp cho từng nhóm.
- Không tạo thêm `filtered.json` tổng ở bước giải nén detail.
- Giữ output dễ đọc theo 3 nhóm:
  - `src/data/json/detail/extracted/ttc-ldt.json`
  - `src/data/json/detail/extracted/ttc-vk-adb.json`
  - `src/data/json/detail/extracted/detail.json`

## Thay đổi đã thực hiện

- Cập nhật `src/scan/extractDetailGzip.js`:
  - Đọc input từ 3 file `src/data/json/by-bidform/*.json`.
  - Đọc từng file `.gz` detail theo đúng group trong `src/data/json/detail/gzip/<group>/*.gz`.
  - Giải nén từng record và ghi dần vào stream `.json.tmp` của group.
  - Chia input theo `DETAIL_EXTRACT_CHUNK_SIZE`, mặc định 500 record/chunk.
  - Chỉ rename `.json.tmp` thành `.json` khi group hoàn tất và không thiếu/không lỗi file gzip.
  - Ghi `manifest.json` gồm thống kê group, chunk, số record, tốc độ và output file.

- Cập nhật `src/config/appConfig.js`:
  - Thêm cấu hình `detailExtractChunkSize` đọc từ `DETAIL_EXTRACT_CHUNK_SIZE`.

- Cập nhật `.env` và `.env.example`:
  - Thêm `DETAIL_EXTRACT_CHUNK_SIZE=500`.

- Cập nhật `README.md`:
  - Mô tả lại lệnh `npm run scan:gzip:extract`.
  - Ghi rõ output mới chỉ còn 3 file theo nhóm và `manifest.json`.
  - Ghi rõ cơ chế chunk + stream `.json.tmp` rồi rename khi hoàn tất.

- Cập nhật `test/mergeIncrementalRecords.test.js`:
  - Thêm test chia chunk extract.
  - Thêm test format item khi ghi JSON array theo stream.

## Luồng sau khi áp dụng

- Bước 1: `npm run auth:token`
  - Lấy runtime token và lưu vào `src/data/json/auth/runtime-token.json`.

- Bước 2: `npm run scan:gzip:bulk`
  - Tải gzip smart-search.
  - Giải nén để lọc metadata.
  - Tạo 3 file input theo nhóm API tại `src/data/json/by-bidform/`.

- Bước 3: `npm run scan:gzip:details`
  - Đọc 3 file input theo nhóm.
  - Tải gzip detail về:
    - `src/data/json/detail/gzip/ttc-ldt/*.gz`
    - `src/data/json/detail/gzip/ttc-vk-adb/*.gz`
    - `src/data/json/detail/gzip/detail/*.gz`

- Bước 4: `npm run scan:gzip:extract`
  - Giải nén gzip đã tải.
  - Ghi stream vào:
    - `src/data/json/detail/extracted/ttc-ldt.json`
    - `src/data/json/detail/extracted/ttc-vk-adb.json`
    - `src/data/json/detail/extracted/detail.json`
  - Ghi thống kê vào `src/data/json/detail/extracted/manifest.json`.

## Kiểm chứng

- Đã chạy kiểm tra syntax:

```powershell
node --check src/scan/extractDetailGzip.js
```

- Đã chạy test:

```powershell
npm test
```

- Kết quả:
  - 9 test pass.
  - 0 test fail.

## Rủi ro còn lại

- Chưa chạy live `npm run scan:gzip:extract` trên bộ gzip hoàn chỉnh trong lần này vì dữ liệu gzip runtime hiện có thể là dữ liệu chạy thử bị dừng giữa chừng.
- Nếu thiếu file `.gz` hoặc gzip lỗi, job extract sẽ dừng và xóa file `.json.tmp` của group lỗi để tránh output nửa vời.
- Bước này vẫn là giải nén sau khi tải đủ gzip detail. Nếu muốn vừa tải gzip vừa giải nén và append vào file group trong cùng job download, cần refactor tiếp `fetchDetailGzip.js` để nối download + extract trong cùng pipeline.
