# Chạy lại pipeline và kiểm tra retry sau proxy mới

## Bối cảnh

Người dùng yêu cầu chạy lại pipeline từ đầu sau khi cập nhật proxy mới và thêm health/cooldown để xem còn retry hay không.

## Thao tác

- Chạy `npm run pipeline:full`.
- Theo dõi log streaming run `2026-06-15T12-37-25Z`.
- Kiểm tra retry/timeout/WARN/ERROR theo từng worker.
- Đếm gzip runtime để xác nhận pipeline vẫn tiến triển.

## Kết quả tại thời điểm ghi report

- Luồng 2 `streaming-bulk-publisher`: thành công.
  - 200 page.
  - 10.000 record.
  - Publish 10.000 task detail, 10.000 task contractor-result, 10.000 task hoso.
  - Thời gian: 37,647 giây.
- Luồng 3 `detail`: thành công.
  - Processed: 10.000.
  - Succeeded: 10.000.
  - Failed: 0.
  - Published HSMT tasks: 10.000.
  - Retry/timeout/WARN/ERROR: 0.
  - Thời gian: 34,9 phút.
- Luồng 3.2 `contractor-result`: thành công.
  - Processed: 10.000.
  - Succeeded: 10.000.
  - Failed: 0.
  - Retry/timeout/WARN/ERROR: 0.
  - Thời gian: 29,251 phút.
- Luồng 4 `hoso`: đang chạy.
  - Tại lần kiểm tra gần nhất: retry/timeout/WARN/ERROR: 0.
- Luồng 5 `hsmt`: đang chạy.
  - Tại lần kiểm tra gần nhất: retry/timeout/WARN/ERROR: 0.

## Gzip tại lần kiểm tra gần nhất

- `03-detail/gzip`: 7.407 file.
- `03-detail/contractor-result/gzip`: 8.852 file.
- `04-ho-so/list/gzip`: 1.200 file.
- `04-ho-so/detail/gzip`: 155 file.
- `05-hsmt/gzip`: 5.021 file.

## Nhận định

Sau khi sắp proxy theo latency và thêm health/cooldown, retry sớm đã biến mất. Hai luồng từng retry mạnh nhất là Luồng 3 và 3.2 đã hoàn tất 10.000/10.000 với 0 retry và 0 failed.

## Rủi ro còn lại

- Pipeline vẫn đang chạy tiếp ở Luồng 4 và Luồng 5 tại thời điểm ghi report.
- Chưa có kết quả cuối của Luồng 4, Luồng 5, 5.1, 5.2 và các bước DB sau streaming.
