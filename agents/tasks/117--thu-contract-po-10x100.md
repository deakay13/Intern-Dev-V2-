# Báo cáo task 117 - Thử Contract PO 10x100

## Mục tiêu

- Tăng cấu hình Contract PO từ `6 request / 100ms` lên `10 request / 100ms`.
- Chạy lại Contract PO list discovery và detail.
- Nếu bị chặn hoặc xuất hiện retry/block thì dừng job và báo cáo.

## Thay đổi cấu hình

- `.env`
  - `CONTRACT_PO_CONCURRENCY=10`
  - `CONTRACT_PO_LIST_CONCURRENCY=10`
  - `CONTRACT_PO_DETAIL_CONCURRENCY=10`
  - Giữ `CONTRACT_PO_REQUEST_DELAY_MS=100`
  - Giữ `CONTRACT_PO_LIST_REQUEST_DELAY_MS=100`
  - Giữ `CONTRACT_PO_DETAIL_REQUEST_DELAY_MS=100`
- `.env.example`
  - Cập nhật cùng cấu hình `10/100ms`.

## Dữ liệu đã xóa trước khi chạy

- `src/data/json/02-smart-search/contract-list`
- `src/data/json/04-ho-so`

Metadata smart-search gốc trong `filtered.json` được giữ lại để tập trung test Contract PO.

## Lệnh đã chạy

```powershell
npm run scan:gzip:bulk
npm run scan:gzip:hoso
npm test
```

## Kết quả Contract list discovery

- Log: `src/data/log/bulk-gzip-2026-06-07T09-21-46-236Z.log`
- Trạng thái: success.
- Cấu hình:
  - Concurrency: `10`
  - Delay: `100ms`
- Kết quả:
  - `notifyNo` kiểm tra: `10000`
  - List fetched: `10000`
  - List failures: `0`
  - Empty lists: `7755`
  - Contracts found: `3280`
  - Unique contracts: `3280`
  - Retry/block/cooldown: `0`
- Thời gian:
  - Contract-list discovery riêng: từ `2026-06-07T09:21:47.103Z` đến `2026-06-07T09:38:28.727Z`.
  - Khoảng `1001.624 giây`, tương đương `16.694 phút`.
  - Bulk job tổng: `16.708 phút`.

## Kết quả Contract detail

- Log: `src/data/log/contract-po-gzip-2026-06-07T09-41-20-802Z.log`
- Manifest: `src/data/json/04-ho-so/manifest.json`
- Trạng thái: success.
- Cấu hình:
  - Detail concurrency: `10`
  - Detail delay: `100ms`
- Kết quả:
  - Source records: `3280`
  - Detail records: `3280`
  - Detail fetched: `3280`
  - Detail failures: `0`
  - File gzip detail: `3280`
  - Retry/block/cooldown: `0`
- Thời gian:
  - `350.284 giây`, tương đương `5.838 phút`.

## Tổng thời gian Contract PO

- List discovery riêng: `16.694 phút`.
- Detail: `5.838 phút`.
- Tổng list + detail: `22.532 phút`.

Nếu lấy theo bulk job tổng thay vì mốc list riêng:

- Bulk job tổng: `16.708 phút`.
- Detail: `5.838 phút`.
- Tổng: `22.546 phút`.

## So sánh với 6x100

- Lần `6/100ms`:
  - List discovery/bulk: `17.044 phút`.
  - Detail: `5.839 phút`.
  - Tổng: khoảng `22.883 phút`.
- Lần `10/100ms`:
  - List discovery riêng: `16.694 phút`.
  - Detail: `5.838 phút`.
  - Tổng: khoảng `22.532 phút`.
- Chênh lệch:
  - Nhanh hơn khoảng `0.351 phút`, tức khoảng `21 giây`.
  - Detail gần như không đổi.
  - List nhanh hơn nhẹ, nhưng không tạo ra cải thiện lớn.

## Đánh giá

- `10/100ms` không bị chặn trong lần chạy này.
- Không có retry, không có cooldown, không có failure.
- Tăng từ `6` lên `10` không làm detail nhanh hơn đáng kể.
- Phần list discovery vẫn là bottleneck chính vì phải gọi đủ `10000 notifyNo`, trong đó `7755` list rỗng.
- Có thể giữ `10/100ms` nếu muốn tốc độ tối đa hiện tại, nhưng lợi ích so với `6/100ms` không lớn trong lần thử này.

## Kiểm chứng

Đã chạy:

```powershell
npm test
```

Kết quả:

- `50/50` test pass.

## Rủi ro còn lại

- Đây là kết quả của một lần chạy live. Website vẫn có thể rate limit ở thời điểm khác.
- Nếu chạy nhiều job liên tiếp, nên tiếp tục theo dõi log `retry/block/cooldown`.

