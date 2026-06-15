# Báo cáo task 118 - Áp dụng pipeline Contract PO list/detail

## Mục tiêu

- Chuyển Luồng 4 sang đúng mô hình:

```text
Contract list workers: 10 request, delay 100ms
        |
        | nếu list có contract
        v
Detail queue
        |
        v
Contract detail workers: 10 request, delay 100ms
```

- Nếu chạy live bị chặn thì dừng ngay và báo cáo.

## Thay đổi đã thực hiện

- `src/scan/fetchHoSoGzip.js`
  - Với `CONTRACT_PO_SOURCE_MODE=filtered-list-discovery`, Luồng 4 không còn đọc `contract-list-source.json` để chạy detail-only.
  - Luồng 4 đọc trực tiếp `src/data/json/02-smart-search/clean/filtered.json`.
  - Nhóm worker list gọi `list-contract-for-po`.
  - Khi list có contract, contract được đẩy ngay sang `detailQueue`.
  - Nhóm worker detail gọi `detail-by-id-for-po` song song trong lúc list vẫn đang chạy.
  - Manifest đổi mode sang `contract-po-filtered-list-discovery-pipeline-download-raw-extract-and-clean`.
  - Bổ sung thống kê `emptyLists` từ chính pipeline.
- `src/scan/fetchBulkGzip.js`
  - Khi mode là `filtered-list-discovery`, Luồng 2 không còn gọi contract-list discovery nữa.
  - Luồng 2 chỉ tạo `filtered.json` và 3 file input detail.
  - Tránh việc gọi list hai lần.
- `README.md`
  - Cập nhật sơ đồ luồng, script, folder output, cấu hình và mô tả module theo pipeline mới.

## Cấu hình dùng để thử

```env
CONTRACT_PO_SOURCE_MODE=filtered-list-discovery
CONTRACT_PO_LIST_CONCURRENCY=10
CONTRACT_PO_DETAIL_CONCURRENCY=10
CONTRACT_PO_LIST_REQUEST_DELAY_MS=100
CONTRACT_PO_DETAIL_REQUEST_DELAY_MS=100
```

Tức là lúc cao điểm có thể có:

- `10` request list.
- `10` request detail.
- Tổng tối đa khoảng `20` request Contract PO đang hoạt động.

## Kiểm chứng test

Đã chạy:

```powershell
npm test
```

Kết quả:

- `50/50` test pass.

## Kết quả chạy live

Đã xóa trước khi chạy:

- `src/data/json/04-ho-so`

Đã chạy:

```powershell
npm run scan:gzip:hoso
```

Log:

- `src/data/log/contract-po-gzip-2026-06-07T16-43-54-238Z.log`

Kết quả quan sát:

- Pipeline hoạt động đúng:
  - list gzip bắt đầu tăng trước.
  - detail gzip bắt đầu tăng song song khi list có contract.
- Tại lần kiểm tra đầu:
  - list gzip: `1136`
  - detail gzip: `191`
  - chưa có retry/block.
- Sau đó xuất hiện retry/cooldown:
  - `ENON_GZIP_RESPONSE`, content-encoding `none`.
  - `ETIMEDOUT` sau `60000ms`.
  - Có retry trên cả `contract-list-*` và `contract-detail-*`.
  - Có cooldown `60000ms` và `180000ms`.
- Đã dừng job theo yêu cầu.

Số file đã tải trước khi dừng:

- list gzip: `6136`
- detail gzip: `1555`

## Đánh giá

- Mô hình pipeline đã áp dụng đúng về mặt code và đã chạy được live.
- Tuy nhiên mức `10 list + 10 detail`, delay `100ms` bị website chặn/timeout trong lần thử này.
- So với cách chạy tuần tự:
  - `10/100ms` list riêng không bị chặn.
  - `10/100ms` detail riêng không bị chặn.
  - Nhưng chạy đồng thời thành `20` request cao điểm thì bị chặn.

## Kết luận

- Cơ chế pipeline là đúng hướng để giảm tổng thời gian vì detail có thể chạy trong lúc list vẫn quét.
- Cấu hình `10 + 10 / 100ms` không nên dùng làm mức ổn định hiện tại.
- Hướng thử tiếp theo hợp lý:
  - `10 list + 3 detail / 100ms`, hoặc
  - `8 list + 4 detail / 100ms`, hoặc
  - `6 list + 6 detail / 100-150ms`.
- Nên chọn cấu hình sao cho tổng request cao điểm thấp hơn `20`, vì ngưỡng này đã gây retry/cooldown.

## Rủi ro còn lại

- File runtime sau lần thử là dữ liệu dở vì job đã bị dừng giữa chừng.
- Nếu muốn chạy lại sạch cần xóa `src/data/json/04-ho-so` trước.

