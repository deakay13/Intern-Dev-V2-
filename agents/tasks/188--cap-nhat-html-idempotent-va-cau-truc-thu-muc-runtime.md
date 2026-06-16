# Báo cáo cập nhật HTML về idempotent và cấu trúc thư mục runtime

## Nội dung đã thay đổi

- Cập nhật `microservices-pipeline-diagram.html` để mô tả rõ trường hợp record cũ ở Luồng 2 được cập nhật nhưng dữ liệu con đã tồn tại.
- Bổ sung bảng trách nhiệm chống trùng theo từng tầng: Luồng 2, Luồng 3.1, Luồng 3.2, Luồng 4, Luồng 5, Luồng 5.2 và Luồng DB.
- Bổ sung cấu trúc thư mục runtime chi tiết trong `src/data`, gồm thư mục token, smart-search, detail, contractor-result, hồ sơ, HSMT, file tải về, manifest và log.
- Làm rõ quy tắc lưu file HSMT tải về dạng phẳng theo mẫu `src/data/json/05-hsmt/files/download/{group}/{notifyNo}__{fileName}__{fileId}.{ext}`.

## File đã chỉnh sửa

- `microservices-pipeline-diagram.html`

## Kiểm tra

- Đã kiểm tra trong HTML có các phần mới:
  - `Khi record cũ được cập nhật nhưng dữ liệu con bị trùng`
  - `Cấu trúc thư mục runtime trong src/data`
  - `technical-requirement-files.ndjson`
  - `download/{group}/{notifyNo}__{fileName}__{fileId}.{ext}`
- Không chạy `npm test` vì thay đổi lần này chỉ là tài liệu HTML, không thay đổi logic runtime.

## Rủi ro còn lại

- Đây là thay đổi tài liệu, không ảnh hưởng chức năng chạy pipeline.
- Nếu sau này đổi tên thư mục runtime trong code, cần cập nhật lại bảng cấu trúc thư mục trong HTML để đồng bộ.
