# Báo cáo lập kế hoạch microservices và Proxy Manager

## Mục tiêu

- Tạo tài liệu Markdown mô tả mô hình microservices cho pipeline hiện tại.
- Vẽ sơ đồ bằng Mermaid để xem luồng tổng thể, dependency, RabbitMQ và Proxy Manager.
- Giải thích chi tiết vai trò từng service, queue, storage, Redis, error handling và kế hoạch triển khai theo pha.

## File đã tạo

- `KIEU_TRUC_MICROSERVICES_PIPELINE.md`

## Nội dung chính

- Sơ đồ tổng thể microservices:
  - Auth Service
  - Bulk Scan Service
  - Detail Scan Service
  - Hoso Service
  - HSMT Service
  - Offline Extract Services
  - Mapping & Preview Service
  - DB Setup & Import
  - Redis
  - RabbitMQ
  - Object Storage
  - Proxy Manager
- Sơ đồ dependency đúng:
  - Luồng 5 HSMT phụ thuộc detail raw từ Luồng 3.
  - Luồng 6 mapping phụ thuộc output raw/clean/extracted đã hoàn tất.
- Thiết kế Proxy Manager:
  - proxy lease
  - health check
  - cooldown
  - endpoint rate-limit
  - sticky session theo token/proxy nếu cần
  - circuit breaker
- Queue RabbitMQ đề xuất.
- Layout Object Storage đề xuất.
- Redis keys đề xuất.
- Task state machine.
- Chiến lược concurrency và dồn slot request.
- Error handling.
- Observability.
- Kế hoạch triển khai 5 pha.

## Kiểm tra

- Tài liệu chỉ là Markdown/Mermaid, không thay đổi code runtime.
- Không chạy `npm test` vì không có thay đổi hành vi code trong task này.

## Rủi ro còn lại

- Đây là tài liệu thiết kế, chưa triển khai microservices thật.
- Khi triển khai cần làm từng pha và kiểm chứng output không đổi so với pipeline hiện tại.
