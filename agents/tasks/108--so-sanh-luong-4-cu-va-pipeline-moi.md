# So sánh luồng 4 cũ và pipeline mới

## Mục tiêu

- Kiểm tra lại log luồng 4 trước khi đổi cơ chế.
- So sánh số lượng và thời gian với cơ chế pipeline mới `list/detail` chạy song song.

## Nguồn kiểm tra

- Log cơ chế cũ:
  - `src/data/log/contract-po-gzip-2026-06-06T18-07-08-634Z.log`
- Log cơ chế mới:
  - `src/data/log/contract-po-gzip-2026-06-06T23-01-36-357Z.log`
- Manifest hiện tại:
  - `src/data/json/04-ho-so/manifest.json`

## Cơ chế cũ

- Mode:
  - `contract-po-download-raw-extract-and-clean`
- Cấu hình:
  - `concurrency=3`
  - `requestDelayMs=300`
  - `pageStart=0`
  - `pageEnd=199`
  - `pageSize=50`
- Cách chạy:
  - Luồng 4 tự tải smart-search riêng.
  - Sau đó tải list Contract PO.
  - Sau đó mới tải detail Contract PO.
  - Các pha chạy nối tiếp, không pipeline list/detail song song.
- Kết quả:
  - Search pages: `200`
  - Search records: `9,992`
  - NotifyNo: `5,787`
  - List fetched: `5,787`
  - Contracts/detail found: `28,789`
  - Detail fetched: `28,789`
  - Failures: `0`
- Tổng gzip ước tính:
  - `200 + 5,787 + 28,789 = 34,776`
- Tổng thời gian:
  - `180.122 phút`
- Tốc độ tổng:
  - Khoảng `193.07 gzip/phút`

## Mốc thời gian theo pha của cơ chế cũ

- `contract-po-search`:
  - Số gzip: `200`
  - Thời gian theo chunk: `0.918 phút`
  - Tốc độ: `217.877 gzip/phút`
- `contract-po-list`:
  - Số gzip: `5,787`
  - Thời gian theo chunk: `29.848 phút`
  - Tốc độ: `193.883 gzip/phút`
- `contract-po-detail`:
  - Số gzip: `28,789`
  - Thời gian theo chunk: `148.954 phút`
  - Tốc độ: `193.275 gzip/phút`

## Cơ chế mới

- Mode:
  - `contract-po-pipeline-from-bulk-metadata-download-raw-extract-and-clean`
- Cấu hình:
  - `pipelineEnabled=true`
  - `listConcurrency=4`
  - `detailConcurrency=4`
  - `listRequestDelayMs=150`
  - `detailRequestDelayMs=150`
- Cách chạy:
  - Không scan smart-search riêng trong luồng 4.
  - Đọc từ `src/data/json/02-smart-search/clean/filtered.json`.
  - Tải list Contract PO.
  - Khi list lấy được contract id thì đẩy vào queue để detail tải ngay.
  - List và detail chạy song song theo pipeline.
- Kết quả:
  - Source records: `10,000`
  - NotifyNo: `10,000`
  - List fetched: `10,000`
  - Contracts/detail found: `3,279`
  - Detail fetched: `3,279`
  - Failures: `0`
- Tổng gzip:
  - `10,000 + 3,279 = 13,279`
- Tổng thời gian:
  - `26.105 phút`
- Tốc độ tổng:
  - Khoảng `508.68 gzip/phút`

## Mốc thời gian theo pha của cơ chế mới

- `contract-po-list`:
  - Số gzip: `10,000`
  - Thời gian theo chunk: `26.014 phút`
  - Tốc độ: `384.404 gzip/phút`
- `contract-po-detail`:
  - Số gzip: `3,279`
  - Thời gian theo chunk: `25.293 phút`
  - Tốc độ: `129.643 gzip/phút`
  - Detail bắt đầu khi list còn đang chạy, nên thời gian detail bị chồng lên thời gian list.

## Đánh giá

- Nếu nhìn tổng thời gian:
  - Cũ: `180.122 phút`
  - Mới: `26.105 phút`
  - Mới nhanh hơn khoảng `6.9 lần`.
- Nếu chuẩn hoá theo số gzip/phút:
  - Cũ: khoảng `193.07 gzip/phút`
  - Mới: khoảng `508.68 gzip/phút`
  - Mới nhanh hơn khoảng `2.64 lần`.
- So sánh tổng thời gian không hoàn toàn ngang bằng vì:
  - Cơ chế cũ tự scan smart-search trong luồng 4.
  - Cơ chế mới dùng lại `filtered.json` từ luồng 2.
  - Cơ chế cũ có `28,789` detail, cơ chế mới chỉ có `3,279` detail do nguồn đầu vào khác.
- Phần cải thiện thật sự đến từ:
  - Tăng concurrency từ `3` lên `4`.
  - Giảm delay từ `300ms` xuống `150ms`.
  - Bỏ scan smart-search lặp trong luồng 4.
  - Cho list/detail chạy pipeline song song thay vì chờ list xong hết mới chạy detail.

## Kết luận

- Cơ chế mới tốt hơn cho mục tiêu tải gzip nhanh.
- Lần chạy mới không có retry, cooldown, block, hoặc failure.
- Cần lưu ý khi so số lượng: cơ chế cũ và mới không cùng nguồn input, nên số detail khác nhau rất lớn. Muốn benchmark tuyệt đối công bằng thì cần chạy hai cơ chế trên cùng một danh sách `notifyNo`.

## Xác minh

- Đây là tác vụ phân tích log, không thay đổi code.
- Không chạy lại test vì không có thay đổi hành vi.
