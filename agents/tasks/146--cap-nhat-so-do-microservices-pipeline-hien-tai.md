# Cập nhật sơ đồ microservices pipeline hiện tại

## Mục tiêu

Cập nhật file `microservices-pipeline-diagram.html` để phản ánh đúng mô hình đang làm trong repo, thay vì mô tả như một thiết kế mục tiêu chung.

## Nội dung đã cập nhật

- Đổi mô tả sơ đồ thành trạng thái hiện tại của hệ thống:
  - Docker Compose dùng một image app `msc-pipeline-app:local`.
  - Infra container gồm `msc-rabbitmq` và `msc-redis`.
  - Runtime data hiện ghi qua shared local volume `./src/data:/app/src/data`.
  - Object Storage MinIO/S3 mới có cấu hình, chưa phải đường ghi mặc định.
- Bổ sung sơ đồ streaming mới:
  - `auth-redis-service` ghi token vào Redis.
  - `streaming-bulk-publisher-service` tải smart-search theo page/batch và publish task.
  - `streaming-detail-worker-service`, `streaming-hoso-worker-service`, `streaming-hsmt-worker-service` consume task song song.
  - RabbitMQ dùng exchange `msc.pipeline` với routing key `task.detail`, `task.hoso`, `task.hsmt`.
- Bổ sung bảng giải thích đường chạy job-stage hiện tại:
  - `auth-service`
  - `bulk-scan-service`
  - `detail-scan-service`
  - `hoso-service`
  - `hsmt-service`
  - `hsmt-extract-service`
  - `hsmt-file-service`
- Bổ sung bảng folder dữ liệu theo từng luồng từ 1 đến 6.
- Ghi rõ Proxy Manager hiện tại vẫn là tầng cấu hình/router trong app qua `PROXY_POOL_*`, chưa phải container độc lập.
- Ghi rõ các cơ chế lỗi và dừng an toàn:
  - HSMT timeout/block thì retry và cooldown.
  - Redis thiếu token thì fallback file token.
  - Streaming queue có thể purge trước khi chạy.
  - Worker nhận message `done` để dừng.
  - Build image không ảnh hưởng container cũ đang chạy.

## File đã thay đổi

- `microservices-pipeline-diagram.html`

## Kiểm chứng

- Đã kiểm tra file được ghi lại thành công.
- Đã tìm lại các nội dung chính trong file:
  - `Streaming Bulk Publisher`
  - `Streaming Detail Worker`
  - `Đường chạy job-stage`
  - `Proxy Manager chưa`
  - `Object Storage`

## Rủi ro còn lại

- Chưa mở trình duyệt để xem trực quan vì thao tác này không cần thiết cho kiểm tra nội dung HTML tĩnh trong lượt này.
- Nếu sau này tách Proxy Manager thành container thật hoặc chuyển runtime data sang MinIO/S3, cần cập nhật lại sơ đồ lần nữa.
