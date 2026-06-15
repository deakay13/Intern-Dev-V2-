# Báo cáo giải nén và so sánh HSMT gzip

## Mục tiêu

Giải nén các gzip Luồng 5 đã tải được thành JSON và so sánh hai nhóm hiện có (`detail`, `ttc-ldt`) xem cấu trúc JSON có giống nhau không.

## Thay đổi đã thực hiện

- Thêm script offline extract HSMT: `src/scan/extractHsmtGzip.js`.
- Thêm npm script: `scan:gzip:hsmt:extract`.
- Thêm test cho logic so sánh schema: `test/extractHsmtGzip.test.js`.
- Cập nhật README để mô tả lệnh extract offline của Luồng 5.

## File output đã tạo

- `src/data/json/05-hsmt/extracted/detail.json`: 1890 dòng.
- `src/data/json/05-hsmt/extracted/ttc-ldt.json`: 1950 dòng.
- `src/data/json/05-hsmt/extracted/ttc-vk-adb.json`: 0 dòng vì chưa có gzip nhóm này.
- `src/data/json/05-hsmt/raw/tbmcgtt-hsmt.raw.json`: 1890 dòng.
- `src/data/json/05-hsmt/clean/tbmcgtt-hsmt.json`: 1890 dòng.
- `src/data/json/05-hsmt/raw/tbmt-hsmt.raw.json`: 1950 dòng.
- `src/data/json/05-hsmt/clean/tbmt-hsmt.json`: 1950 dòng.
- `src/data/json/05-hsmt/extract-manifest.json`: manifest extract và so sánh schema.

## Kết quả so sánh

- Hai nhóm có cùng top-level keys:
  - `bidInvContractorOfflineDTO`
  - `bidaInvChapterConfList`
  - `bidoInvBiddingDTO`
  - `bidoInvFileDTO`
  - `dtoList`
- Hai nhóm không giống hoàn toàn ở schema lồng bên trong.
- Số schema paths:
  - `detail`: 71
  - `ttc-ldt`: 113
- Khác biệt:
  - Chỉ có ở `detail`: 3 paths.
  - Chỉ có ở `ttc-ldt`: 45 paths.
- Khác biệt lớn nhất nằm ở `bidInvContractorOfflineDTO` và một số field trong `bidaInvChapterConfList`.

## Kiểm chứng

- `node --check src/scan/extractHsmtGzip.js`: pass.
- `npm test -- test/extractHsmtGzip.test.js`: pass.
- `npm run scan:gzip:hsmt:extract`: pass, giải nén 3840 gzip, failed 0.
- `npm test`: pass 57/57.

## Rủi ro còn lại

- Nhóm `ttc-vk-adb` chưa có gzip nên chưa thể so sánh.
- So sánh hiện tại là schema từ dữ liệu đã tải được, không khẳng định toàn bộ endpoint luôn có cùng schema với các bản ghi chưa tải.
