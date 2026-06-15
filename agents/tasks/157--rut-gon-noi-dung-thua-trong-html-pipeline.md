# Rút gọn nội dung thừa trong HTML pipeline

## Yêu cầu

Xóa các đoạn mô tả không cần thiết trong `microservices-pipeline-diagram.html` theo ảnh người dùng chỉ ra, nhưng vẫn giữ lại sơ đồ, bảng luồng, bảng log, logic vận hành và cấu trúc database chính.

## Thay đổi đã thực hiện

- Xóa đoạn mô tả dưới tiêu đề chính của trang.
- Xóa đoạn mô tả mở đầu trong phần `Log và terminal progress từng luồng`.
- Xóa câu mô tả mở đầu trong phần `Cấu trúc database đích`.
- Xóa toàn bộ section `File HTML này có những gì`.

## File đã thay đổi

- `microservices-pipeline-diagram.html`
- `agents/tasks/157--rut-gon-noi-dung-thua-trong-html-pipeline.md`

## Kiểm tra

- Đã kiểm tra bằng `rg` các cụm:
  - `File HTML này có những gì`
  - `Luồng 7 tạo schema`
  - `Khi chạy streaming, tiến độ`
  - `Bản này mô tả đường chạy`
- Kết quả: không còn xuất hiện trong `microservices-pipeline-diagram.html`.

## Rủi ro còn lại

- Không có thay đổi logic code hoặc Docker.
- Không chạy `npm test` vì thay đổi chỉ là nội dung HTML tĩnh, không ảnh hưởng runtime.
