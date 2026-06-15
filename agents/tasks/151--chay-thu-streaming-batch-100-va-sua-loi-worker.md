# Báo cáo chạy thử streaming batch 100 và sửa lỗi worker

## Mục tiêu

- Áp dụng kiểu chạy streaming: Luồng 2 tải smart-search theo từng batch khoảng 100 bản ghi, giải nén/lọc xong thì đẩy task ngay sang các worker Luồng 3.1, 3.2 và 4.
- Luồng 3.1 sau khi tải detail thành công sẽ phát sinh task HSMT cho Luồng 5.
- Đảm bảo worker không dừng sớm khi RabbitMQ đã nhận tín hiệu `done` nhưng vẫn còn message đang xử lý.
- Chạy thử bằng Docker để kiểm tra các luồng có chạy song song và có bị fail/block không.

## Thay đổi chính

- Cập nhật `src/microservices/streamingBulkPublisher.js`:
  - Luồng 2 publish theo batch, mặc định 2 page mỗi batch tương đương khoảng 100 record.
  - Luồng 2 chỉ publish task cho `detail`, `contractor-result`, `hoso`; không publish HSMT trực tiếp.
  - Bổ sung chống trùng task bằng khóa record ổn định, tránh hai worker ghi cùng một file `.gz.tmp`.
  - Bổ sung thống kê `duplicateTasksSkipped`, `batches`, `uniqueRecords`.

- Cập nhật `src/microservices/streamingWorker.js`:
  - Worker `detail` publish task HSMT sau khi từng detail task xử lý xong.
  - Worker `detail` chỉ gửi tín hiệu `done` cho HSMT khi đã xử lý đủ số detail task kỳ vọng.
  - Worker nhận `done` không thoát ngay, mà đợi `processed >= expectedTasks` để tránh dừng sớm do RabbitMQ prefetch.
  - Task lỗi cũng được tính vào `processed` để worker không treo vô hạn.

- Cập nhật `src/scan/fetchBulkGzip.js`:
  - Tự tạo lại thư mục output khi `src/data` đã bị xóa sạch.
  - Tránh lỗi `ENOENT ... page-0000.gz.tmp` khi chạy từ trạng thái data trống.

- Cập nhật `README.md`:
  - Mô tả lại luồng streaming hiện tại: Luồng 2 publish batch, Luồng 3.1 sinh task HSMT, Luồng 5 chạy theo detail-ready.

## Kết quả chạy thử Docker streaming

- Run ID: `stream-2026-06-11T09-07-18-864Z`.
- Luồng 2:
  - 200 page.
  - 100 batch.
  - 9.998 record hợp lệ.
  - Bỏ qua 2 task trùng.
  - Publish 9.998 task cho `detail`, 9.998 task cho `contractor-result`, 9.998 task cho `hoso`.
  - Thời gian: khoảng 2,25 phút.

- Luồng 3.1 `detail`:
  - Processed: 9.998.
  - Succeeded: 9.998.
  - Failed: 0.
  - Published HSMT tasks: 9.998.
  - Thời gian: khoảng 32,14 phút.

- Luồng 3.2 `contractor-result`:
  - Processed: 9.998.
  - Succeeded: 9.998.
  - Failed: 0.
  - Thời gian: khoảng 23,73 phút.

- Luồng 4 `hoso`:
  - Processed: 9.998.
  - Succeeded: 9.998.
  - Failed: 0.
  - Thời gian: khoảng 38,55 phút.

- Luồng 5 `hsmt`:
  - Processed: 9.998.
  - Succeeded: 9.998.
  - Failed: 0.
  - Thời gian: khoảng 32,18 phút.

- RabbitMQ sau khi chạy:
  - `detail-tasks`: 0 ready, 0 unacknowledged.
  - `contractor-result-tasks`: 0 ready, 0 unacknowledged.
  - `hoso-tasks`: 0 ready, 0 unacknowledged.
  - `hsmt-tasks`: 0 ready, 0 unacknowledged.

## Lỗi gặp và hướng xử lý

- Lỗi chạy từ data trống:
  - Nguyên nhân: thư mục ghi gzip/page raw chưa tồn tại sau khi xóa `src/data`.
  - Xử lý: tạo thư mục output trước khi ghi `.gz.tmp` và raw JSON.

- Lỗi Hoso fail do ghi trùng file tạm:
  - Nguyên nhân: dữ liệu smart-search có record trùng, task trùng được publish song song.
  - Xử lý: dedupe record trước khi publish task.

- Lỗi worker dừng sớm:
  - Nguyên nhân: message `done` có thể được worker nhận trước khi các message đang prefetch xử lý xong.
  - Xử lý: worker chỉ finish khi đã nhận `done` và số task đã xử lý đạt đúng số lượng kỳ vọng.

- Retry mạng:
  - Có xuất hiện `ETIMEDOUT` và `ECONNRESET`.
  - Các lỗi này đều được retry và kết quả cuối cùng không có task fail.

## Kiểm chứng

- `npm test`: pass 71/71.
- `docker compose ps -a`: chỉ còn `msc-rabbitmq` và `msc-redis` đang chạy; các job container đã kết thúc.
- `rabbitmqctl list_queues`: toàn bộ queue task đều sạch, không còn message tồn đọng.

## Rủi ro còn lại

- Đây là kết quả chạy thật theo cấu hình/proxy hiện tại; tốc độ có thể thay đổi theo mạng và trạng thái proxy.
- RabbitMQ và Redis vẫn đang chạy để giữ hạ tầng sau test; có thể dừng bằng `docker compose down` khi không cần dùng tiếp.
