# Báo cáo vẽ sơ đồ trực quan microservices pipeline

## Mục tiêu

- Tạo một hình vẽ trực quan dễ nhìn hơn sơ đồ Mermaid trong Markdown.
- Minh họa các thành phần:
  - Scheduler
  - Auth Service
  - Redis Cache
  - Proxy Manager
  - Bulk/Detail/Hoso/HSMT services
  - RabbitMQ queues
  - Object Storage
  - Offline Extract services
  - Mapping Service
  - DB Setup/Import

## File đã tạo

- `microservices-pipeline-diagram.html`

## Ghi chú

- File HTML chứa SVG inline, mở trực tiếp bằng browser là xem được.
- Đây là tài liệu minh họa kiến trúc, không thay đổi code runtime.

## Kiểm tra

- Không chạy `npm test` vì chỉ thêm tài liệu HTML/SVG.
