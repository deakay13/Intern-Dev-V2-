# Báo cáo task 170 - Thu gọn lane Docker runtime trong HTML

## Mục tiêu

- Làm gọn phần `0. Docker runtime` trong `microservices-pipeline-diagram.html` sau khi đã xóa nội dung mô tả cũ, tránh để một khung trống lớn ở đầu sơ đồ.

## Thay đổi

- Giảm chiều cao lane `Docker runtime` từ `92` xuống `46`.
- Giữ lại tiêu đề lane để phân nhóm runtime.
- Kéo các box `Command`, `RabbitMQ`, `Redis`, `Shared data` lên gần phần tiêu đề hơn.
- Cập nhật lại các đường nối SVG tương ứng với tọa độ mới.

## Kiểm chứng

- Đã đọc lại đoạn SVG đầu file để xác nhận:
  - Lane không còn trống lớn.
  - Các box runtime đã nằm ngay bên dưới tiêu đề.
  - Các đường nối đã dùng tọa độ mới.

## Rủi ro còn lại

- Chỉ thay đổi bố cục HTML/SVG, không thay đổi logic chạy hệ thống.
