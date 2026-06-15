# Báo cáo tác vụ: cập nhật luồng dữ liệu và hành vi cào lần 1/lần 2

## Mục tiêu

- Cập nhật README theo luồng dữ liệu hiện tại.
- Mô tả rõ khi cào lần 1 và cào lần 2 thì từng job xử lý như thế nào.
- Kiểm tra lại cấu hình và test sau cập nhật.

## Thay đổi

- Cập nhật `README.md`:
  - Thêm phần `Cào Lần 1 Và Lần 2`.
  - Ghi rõ `scan:gzip:details` hiện vừa tải raw gzip vừa stream extracted JSON.
  - Ghi rõ `scan:gzip:extract` chỉ là lệnh rebuild thủ công.
  - Ghi rõ lần 2 bulk có thể early-exit và merge incremental.
  - Ghi rõ lần 2 detail sẽ skip endpoint nếu gzip cũ hợp lệ và `DETAIL_FORCE_REFRESH=false`.
  - Ghi rõ DB import dùng staging và `MERGE` theo `recordKey`.
  - Sửa ghi chú `FORCE_REFRESH` chỉ áp cho bulk, còn detail dùng `DETAIL_FORCE_REFRESH`.
  - Sửa đoạn cũ nói bảng nghiệp vụ còn skeleton.
- Cập nhật `.env.example`:
  - `DETAIL_REQUEST_DELAY_MS=150` theo cấu hình benchmark ổn định hiện tại.

## Hành vi chính đã xác nhận từ code

- Lần 1:
  - Chưa có runtime data nên bulk tải page gzip, ghi `filtered.json`, chia 3 file input detail.
  - Detail tải gzip từ endpoint và ghi luôn extracted JSON.
  - DB import bulk insert vào staging rồi `MERGE`.
- Lần 2:
  - Bulk đọc `filtered.json` cũ, merge incremental và có thể early-exit khi gặp record đã có.
  - Detail đọc 3 file input mới sau merge; gzip hợp lệ thì skip network, gzip thiếu/hỏng thì tải lại.
  - Extracted JSON được rebuild mỗi lần chạy detail.
  - DB import insert/update theo hash, record không đổi thì giữ nguyên.

## Kiểm chứng

- Đã chạy `npm test`: 12 test pass.

## Ghi chú

- Không chạy lại live crawl trong tác vụ này.
- Không thay đổi logic code crawler trong tác vụ này.
