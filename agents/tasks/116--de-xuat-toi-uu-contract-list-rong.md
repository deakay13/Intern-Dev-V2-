# Báo cáo task 116 - Đề xuất tối ưu quét Contract PO list rỗng

## Mục tiêu

- Đánh giá cách tối ưu việc gọi `list-contract-for-po` khi nhiều `notifyNo` trả list rỗng.
- Giữ mục tiêu chính:
  - Không lấy hợp đồng ngoài scope `filtered.json` của Luồng 2.
  - Không bỏ sót contract nếu chọn chế độ đầy đủ.
  - Giảm thời gian khi phải quét `10000 notifyNo`.

## Kết quả quan sát từ dữ liệu hiện tại

- Tổng list đã gọi: `10000`.
- List rỗng: `7755`.
- List có contract: `2245`.
- Contract detail cần tải: `3280`.
- Nhóm rỗng nhiều nhất:
  - `ttc-ldt`: `6463` list rỗng, chiếm `83.34%` tổng list rỗng.
  - `detail`: `1286` list rỗng, chiếm `16.58%`.
  - `ttc-vk-adb`: `6` list rỗng, chiếm `0.08%`.

## Đánh giá field có thể dự đoán rỗng

- `bidForm` chỉ giúp biết xác suất rỗng, không đủ để khẳng định:
  - `DTRR`: `78.26%` rỗng.
  - `CHCT`: `83.10%` rỗng.
  - `CGTTRG`: `68.04%` rỗng.
  - `KHAC`: `100%` rỗng trong lần này, nhưng chỉ có `6` record.
- `processApply`, `planType`, `bidMode`, `isInternet`, `isDomestic`, `status`, `statusForNotify` không đủ làm rule bỏ qua an toàn.
- Kết luận: hiện chưa có field trong `filtered.json` đảm bảo chắc chắn `notifyNo` có contract.

## Các hướng tối ưu khả thi

### 1. Giữ chế độ đầy đủ nhưng tối ưu xử lý list rỗng

- Vẫn gọi đủ `list-contract-for-po` cho mọi `notifyNo`.
- Nếu response gzip là list rỗng:
  - Ghi vào `empty-contract-list-index.json`.
  - Không tạo raw/clean chi tiết cho list rỗng.
  - Có thể không giữ file `.gz` rỗng nếu không cần audit từng response.
- Ưu điểm:
  - Không mất dữ liệu.
  - Giảm số file nhỏ và giảm I/O ổ đĩa.
- Nhược điểm:
  - Không giảm đáng kể số request mạng.

### 2. Cache list rỗng theo `notifyNo`

- Lần 1 gọi đủ list và ghi:
  - `notifyNo`
  - `bidForm`
  - `decisionDate`
  - `originalPublicDate`
  - thời điểm kiểm tra
  - trạng thái rỗng/không rỗng
- Lần sau:
  - Nếu `notifyNo` từng rỗng và metadata không đổi thì skip.
  - Nếu metadata thay đổi hoặc quá TTL thì gọi lại.
- Ưu điểm:
  - Tăng tốc mạnh cho lần chạy thứ 2 trở đi.
  - Vẫn giữ độ an toàn bằng TTL.
- Nhược điểm:
  - Lần đầu vẫn phải gọi đủ.
  - Cần chính sách TTL để tránh bỏ sót hợp đồng vừa phát sinh.

### 3. Dùng contract-search làm positive prefilter

- Chạy smart-search contract để lấy nhanh các `notifyNo` có contract.
- Với các `notifyNo` match, gọi list/detail trước.
- Phần còn lại có thể:
  - Gọi list sau để đảm bảo đầy đủ.
  - Hoặc bỏ qua nếu chạy chế độ nhanh.
- Ưu điểm:
  - Có contract sớm.
  - Có thể cho ra dữ liệu nhanh hơn nếu chấp nhận chế độ không đầy đủ.
- Nhược điểm:
  - Lần trước contract-search chỉ đưa về ít hơn cơ chế list discovery đầy đủ.
  - Nếu chỉ dựa vào contract-search sẽ thiếu contract.

### 4. Chia chế độ chạy

- `full`:
  - Gọi đủ `10000 notifyNo`.
  - Đảm bảo đầy đủ nhất.
- `fast`:
  - Ưu tiên contract-search và cache.
  - Bỏ qua list rỗng đã biết.
- `audit`:
  - Chạy lại mẫu các record từng rỗng để đo tỷ lệ phát sinh contract mới.
- Ưu điểm:
  - Linh hoạt theo mục tiêu chạy thật.
  - Có thể vừa nhanh hằng ngày vừa vẫn kiểm tra đầy đủ định kỳ.
- Nhược điểm:
  - Cần thêm cấu hình và thống kê.

### 5. Ưu tiên nhóm có hiệu suất cao

- Chạy trước nhóm `detail/CGTTRG` vì tỷ lệ có contract cao hơn `ttc-ldt`.
- Sau đó chạy `ttc-ldt/DTRR`, `ttc-ldt/CHCT`.
- `ttc-vk-adb/KHAC` có thể chạy cuối vì lần này `6/6` rỗng.
- Ưu điểm:
  - Có dữ liệu detail sớm hơn.
  - Không giảm tổng thời gian nếu vẫn chạy đầy đủ, nhưng cải thiện thời gian có kết quả đầu tiên.
- Nhược điểm:
  - Không loại bỏ request rỗng.

## Đề xuất chọn

- Giai đoạn hiện tại nên chọn kết hợp:
  - `1`: tối ưu xử lý list rỗng để giảm file nhỏ/I/O.
  - `2`: cache list rỗng để tăng tốc các lần chạy sau.
  - `5`: ưu tiên nhóm có hiệu suất cao trước.
- Chưa nên bỏ qua cứng `ttc-ldt`, `DTRR`, `CHCT` vì vẫn có contract:
  - `DTRR`: `1193` list có contract.
  - `CHCT`: `439` list có contract.

## Kiểm chứng

- Không thay đổi code trong task này.
- Không chạy test vì đây là đánh giá/đề xuất.

