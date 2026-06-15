# Pipeline queue cho Luồng 4 list/detail song song

## Mục tiêu

Tối ưu Luồng 4 để không còn chạy theo kiểu:

```text
list toàn bộ notifyNo xong -> mới bắt đầu detail toàn bộ contract id
```

Luồng mới phải chạy dạng pipeline:

```text
list lấy được contract id -> đẩy ngay vào detail queue
detail tải contract detail song song
trong lúc đó list vẫn tiếp tục tải phần tiếp theo
```

## Cấu hình đã cập nhật

Đã cập nhật `.env`, `.env.example`, `src/config/appConfig.js`, `README.md`.

Cấu hình Luồng 4 hiện tại:

```env
CONTRACT_PO_CONCURRENCY=3
CONTRACT_PO_REQUEST_DELAY_MS=150
CONTRACT_PO_PIPELINE_ENABLED=true
CONTRACT_PO_LIST_CONCURRENCY=3
CONTRACT_PO_DETAIL_CONCURRENCY=3
CONTRACT_PO_LIST_REQUEST_DELAY_MS=150
CONTRACT_PO_DETAIL_REQUEST_DELAY_MS=150
CONTRACT_PO_FORCE_REFRESH=false
CONTRACT_PO_MAX_ATTEMPTS=12
CONTRACT_PO_COOLDOWN_MS=180000
CONTRACT_PO_COOLDOWN_EVERY_FAILURES=3
```

Ghi chú:

- `CONTRACT_PO_CONCURRENCY` và `CONTRACT_PO_REQUEST_DELAY_MS` giữ lại làm fallback cho cấu hình cũ.
- Luồng mới dùng chính:
  - `CONTRACT_PO_LIST_CONCURRENCY`
  - `CONTRACT_PO_DETAIL_CONCURRENCY`
  - `CONTRACT_PO_LIST_REQUEST_DELAY_MS`
  - `CONTRACT_PO_DETAIL_REQUEST_DELAY_MS`

## Thay đổi code

- Sửa `src/scan/fetchHoSoGzip.js`:
  - Thêm async queue nội bộ cho Contract PO detail.
  - Thêm gate delay riêng cho detail workers.
  - Pha list vẫn đọc source từ `src/data/json/02-smart-search/clean/filtered.json`.
  - List worker gọi `list-contract-for-po`, lưu list gzip/raw/clean.
  - Khi list response được giải nén và có contract id mới, contract được đẩy ngay vào detail queue.
  - Detail workers chạy song song, lấy contract từ queue để gọi `detail-by-id-for-po`, lưu detail gzip/raw/clean.
  - Manifest đổi mode thành `contract-po-pipeline-from-bulk-metadata-download-raw-extract-and-clean`.
  - Manifest/log ghi rõ:
    - `pipelineEnabled`
    - `listConcurrency`
    - `detailConcurrency`
    - `listRequestDelayMs`
    - `detailRequestDelayMs`

## Hành vi mới

Luồng mới không cần chờ đủ toàn bộ list mới chạy detail.

Thực tế còn nhanh hơn cách chờ đủ chunk cố định:

- List response nào tải xong và giải nén được contract id thì đẩy sang detail queue ngay.
- Detail bắt đầu tải contract detail trong khi các list request tiếp theo vẫn đang chạy.
- Log `gzip download chunk` vẫn gom 25 gzip để dễ quan sát tiến độ.

Sơ đồ:

```text
filtered.json từ Luồng 2
        |
        v
list workers: 3 request song song, delay 150ms
        |
        |-- mỗi list gzip xong -> giải nén -> lấy contract id
        v
detail queue
        |
        v
detail workers: 3 request song song, delay 150ms
        |
        v
detail gzip/raw/clean
```

## Xác minh

Đã kiểm tra cấu hình hiệu lực:

- `contractPoPipelineEnabled=true`
- `contractPoListConcurrency=3`
- `contractPoDetailConcurrency=3`
- `contractPoListRequestDelayMs=150`
- `contractPoDetailRequestDelayMs=150`

Đã chạy:

```powershell
npm test
```

Kết quả:

- 47 test pass.
- 0 test fail.

## Rủi ro còn lại

- Chưa chạy live benchmark lại `npm run scan:gzip:hoso` vì luồng này có thể tải hàng chục nghìn detail Contract PO và mất nhiều thời gian.
- Tổng request đồng thời tối đa hiện có thể là 6 request: 3 list + 3 detail. Nếu website bắt đầu chặn, cần giảm một trong hai:
  - `CONTRACT_PO_LIST_CONCURRENCY`
  - `CONTRACT_PO_DETAIL_CONCURRENCY`
  - hoặc tăng delay lên 200-300ms.
