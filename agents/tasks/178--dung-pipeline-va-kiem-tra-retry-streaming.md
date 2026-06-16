# Dừng pipeline và kiểm tra retry streaming

## Bối cảnh

Người dùng yêu cầu dừng lần chạy `npm run pipeline:full` vì các worker bắt đầu retry hàng loạt.

## Việc đã làm

- Dừng pipeline đang chạy.
- Dừng các container Docker runtime bằng `docker compose down --remove-orphans`.
- Kill các tiến trình `node`, `npm` và `docker compose run` còn giữ worker streaming.
- Kiểm tra lại `docker compose ps`, xác nhận không còn container đang chạy.
- Đọc log các worker streaming sinh lúc `2026-06-15T11-28-43Z`.
- Probe lại endpoint direct và qua 3 proxy đầu trong pool bằng `npm run proxy:probe`.

## Kết quả kiểm tra

- Luồng 2 `streaming-bulk-publisher` chạy thành công:
  - 200 page.
  - 10.000 record.
  - 10.000 task detail.
  - 10.000 task contractor-result.
  - 10.000 task hoso.
- Luồng 3, 3.2 và 4 đều retry do `ETIMEDOUT` / `Request aborted after 60000ms`.
- Không thấy HTTP `429` hoặc `500` trong các log được kiểm tra.
- Lỗi `Channel closed` xuất hiện sau khi dừng RabbitMQ/worker, nên đây là hệ quả của thao tác dừng, không phải nguyên nhân retry ban đầu.
- Probe direct:
  - Luồng 3 trả `200 gzip`.
  - Luồng 4 trả `200 gzip`.
- Probe qua 3 proxy đầu:
  - Luồng 3 và 4 đều trả `200 gzip`.
  - Proxy chạy chậm hơn direct nhiều lần.

## Nhận định

Nguyên nhân nhiều khả năng là tổng tải đồng thời quá cao khi streaming bật cùng lúc Luồng 3, Luồng 3.2 và Luồng 4 sau khi Luồng 2 publish 30.000 task. Các proxy không chết khi gọi đơn lẻ, token cũng dùng được, nhưng khi nhiều worker cùng bắn request thì proxy/endpoint bị nghẽn và dẫn tới timeout 60 giây.

## Rủi ro còn lại

- Chưa chạy lại full pipeline sau khi hạ tải.
- Chưa benchmark lại toàn bộ 10 proxy trong điều kiện concurrency cao.
- Lần chạy đã tạo một phần dữ liệu runtime mới trong `src/data/json` do Luồng 2 hoàn tất trước khi dừng.
