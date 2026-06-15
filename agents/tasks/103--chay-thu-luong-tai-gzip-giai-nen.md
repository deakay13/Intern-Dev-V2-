# Chạy thử các luồng tải gzip và giải nén
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Phạm vi

- Ngày chạy thực tế: 2026-06-07, giờ máy Asia/Saigon.
- Đã xoá runtime artifact trước khi chạy: `.json`, `.gz`, `.tmp` trong `src/data/json`.
- Số file đã xoá trước chạy: 22,325 file, khoảng 2,353.50 MB.
- Có chạy các luồng tải gzip và giải nén/raw extract:
  - Luồng 1: lấy token.
  - Luồng 2: scan smart-search gzip.
  - Luồng 3: detail gzip và contractor-result.
  - Luồng 4: Hồ Sơ Contract PO gzip.
- Không chạy clean mapped nghiệp vụ và không insert database:
  - Không chạy `db:preview:*`.
  - Không chạy `db:setup`.
  - Không chạy `db:import:*`.
  - `src/data/json/05-procurement-mapped` vẫn trống sau lần chạy.

## Lệnh đã chạy

- `npm run auth:token`
- `npm run scan:gzip:bulk`
- `npm run scan:gzip:details`
- `npm run scan:gzip:hoso`

## Cấu hình chính khi chạy

- Smart-search bulk:
  - `PAGE_START=0`
  - `PAGE_END=199`
  - `PAGE_SIZE=50`
  - `CONCURRENCY=10`
  - `FORCE_REFRESH=true`
  - `MERGE_MODE=incremental`
- Detail:
  - `DETAIL_GROUP_PARALLELISM=3`
  - `DETAIL_CONCURRENCY_PER_GROUP=3`
  - `DETAIL_REQUEST_DELAY_MS=150`
  - `DETAIL_FORCE_REFRESH=false`
  - Contractor-result đang bật.
- Hồ Sơ Contract PO:
  - `CONTRACT_PO_CONCURRENCY=3`
  - `CONTRACT_PO_REQUEST_DELAY_MS=300`
  - `CONTRACT_PO_FORCE_REFRESH=false`
  - Trang chạy: 0 đến 199, mỗi trang 50 record.

## Kết quả thời gian

- Luồng 1 - Lấy token:
  - Thời gian: 0.331 giây.
  - Kết quả: có token runtime, có cookie phiên.
  - Log: `src/data/log/auth-token-2026-06-06T17-16-42-167Z.log`.

- Luồng 2 - Smart-search gzip:
  - Thời gian tổng: 20.209 giây, khoảng 0.337 phút.
  - Số page tải: 200/200.
  - Số record ghi: 10,000.
  - Tốc độ log ghi nhận: khoảng 494.829 record/giây, 9.897 page/giây.
  - Chia input detail:
    - `ttc-ldt.json`: 8,107 record.
    - `detail.json`: 1,887 record.
    - `ttc-vk-adb.json`: 6 record.
  - Chunk gzip: 200 gzip, 8 chunk.
  - Log: `src/data/log/bulk-gzip-2026-06-06T17-17-13-547Z.log`.

- Luồng 3 - Detail gzip + contractor-result:
  - Thời gian tổng: 41.856 phút.
  - Tổng record xử lý: 10,000.
  - Fetched: 10,000.
  - Failed: 0.
  - Retry/block thực sự: 0 dòng.
  - Pha 3.1 - detail hiện tại:
    - `ttc-vk-adb`: 6 record, 0.016 phút.
    - `detail`: 1,887 record, 4.870 phút.
    - `ttc-ldt`: 8,107 record, 20.944 phút.
    - Do 3 nhóm chạy song song, thời gian pha này bị chi phối bởi `ttc-ldt`.
  - Pha 3.2 - contractor-result:
    - `ttc-vk-adb`: 6 record, 0.015 phút.
    - `detail`: 1,887 record, 4.859 phút.
    - `ttc-ldt`: 8,107 record, 20.909 phút.
    - Do 3 nhóm chạy song song, thời gian pha này cũng bị chi phối bởi `ttc-ldt`.
  - Ghi chú: tổng luồng 3 dài khoảng gấp đôi detail cũ vì hiện chạy thêm contractor-result sau detail thường.
  - Log: `src/data/log/detail-gzip-2026-06-06T17-20-25-377Z.log`.

- Luồng 4 - Hồ Sơ Contract PO:
  - Thời gian tổng: 180.122 phút, khoảng 3 giờ 7 giây.
  - Search page: 200.
  - Search record: 9,992.
  - NotifyNo có hồ sơ/list: 5,787.
  - List fetched: 5,787.
  - Contracts found: 28,789.
  - Detail fetched: 28,789.
  - List failures: 0.
  - Detail failures: 0.
  - Retry/block thực sự: 0 dòng.
  - Theo chunk log:
    - `contract-po-search`: 200 gzip, từ 18:07:16.009Z đến 18:08:11.086Z.
    - `contract-po-list`: 5,787 gzip, từ 18:08:19.065Z đến 18:38:09.942Z.
    - `contract-po-detail`: 28,789 gzip, từ 18:38:18.741Z đến 21:07:15.959Z.
  - Ghi chú: đây là bottleneck lớn nhất vì phải gọi 28,789 request detail.
  - Log: `src/data/log/contract-po-gzip-2026-06-06T18-07-08-634Z.log`.

## Output sau chạy

- Tổng runtime output:
  - `.gz`: 54,976 file, khoảng 138.82 MB.
  - `.json`: 419 file, khoảng 2,855.92 MB.
- Theo folder:
  - `01-auth`: 1 file, khoảng 0 MB.
  - `02-smart-search`: 404 file, khoảng 50.67 MB.
  - `03-detail`: 20,008 file, khoảng 429.16 MB.
  - `04-ho-so`: 34,982 file, khoảng 2,514.91 MB.
  - `05-procurement-mapped`: 0 file, 0 MB.

## Đánh giá

- Luồng 2 đang rất nhanh và ổn định: 200 page trong khoảng 20 giây.
- Luồng 3 chạy sạch, không lỗi, nhưng thời gian tăng lên 41.856 phút vì có thêm contractor-result. Nếu chỉ tính detail thường thì nhóm chậm nhất là `ttc-ldt` khoảng 20.944 phút.
- Luồng 4 là điểm nghẽn chính của toàn hệ thống hiện tại. Nguyên nhân không phải gzip lớn, mà là số lượng request detail rất lớn: 28,789 request đến `detail-by-id-for-po`.
- Lần chạy này không bị chặn, không có WARN/ERROR, không có retry thật sự. Vì vậy thời gian đo có thể xem là mốc chạy sạch cho cấu hình hiện tại.
- Nếu cần tối ưu tiếp, ưu tiên nằm ở luồng 4:
  - Ghi log thời gian tách pha search/list/detail trực tiếp vào manifest thay vì chỉ suy từ chunk log.
  - Xem lại trường nào đã có đủ trong list endpoint để giảm số detail request bắt buộc.
  - Thử tăng riêng `CONTRACT_PO_CONCURRENCY` có kiểm soát, vì hiện luồng 4 chỉ chạy concurrency 3 và delay 300 ms.
  - Nếu vẫn cần toàn bộ detail, nên benchmark các mức concurrency riêng cho Contract PO giống cách đã làm với detail.

## Xác minh

- Đã kiểm tra log kết thúc của 4 luồng.
- Đã kiểm tra tổng file `.gz`/`.json` sau chạy.
- Đã kiểm tra `WARN`/`ERROR`: 0 dòng.
- Đã kiểm tra các dấu hiệu retry/block thật sự như `Retrying`, `paused after attempt`, `ECONNRESET`, `Unexpected token`, `job failed`: 0 dòng.
- Không chạy test code vì không thay đổi source code trong task này; đây là task vận hành live job và ghi nhận số liệu.

## Rủi ro còn lại

- Luồng 4 có file JSON rất lớn, tổng JSON của riêng `04-ho-so` khoảng 2.5 GB, nên các bước clean/import sau đó có thể trở thành bottleneck RAM nếu đọc toàn bộ file một lần.
- Kết quả thời gian phụ thuộc mạng và trạng thái website tại thời điểm chạy; cần thêm benchmark nhiều lần nếu muốn chọn cấu hình tối ưu lâu dài.
