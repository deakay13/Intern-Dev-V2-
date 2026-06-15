# Báo cáo task 169 - Cập nhật DB camelCase ID và mapping doc

## Mục tiêu

- Xóa nội dung runtime image/infra không còn cần thiết trong `microservices-pipeline-diagram.html`.
- Bổ sung phần trường dữ liệu mapping nguồn cho bảng mô tả database.
- Chuẩn hóa các cột khóa dạng `*_id` sang camelCase để đồng bộ với các cột còn lại.

## Thay đổi chính

- Cập nhật `microservices-pipeline-diagram.html`:
  - Xóa 2 dòng mô tả `Image app...` và `Không còn đường job-stage...` trong lane `Docker runtime`.
  - Bổ sung cột `Trường mapping nguồn` trong bảng `Cột và mô tả bảng`.
  - Chuẩn hóa các khóa ID trong bảng, SVG diagram và mô tả quan hệ sang camelCase, ví dụ `goiThauId`, `tbmtId`, `ttChungId`, `ctHopDongId`.
- Cập nhật `README.md`:
  - Đồng bộ bảng database với cột mapping nguồn.
  - Chuẩn hóa các khóa ID trong tài liệu sang camelCase.
- Cập nhật DB layer:
  - `src/db/procurementSchema.js` đổi tên cột ID/FK từ snake_case sang camelCase trong schema và foreign key definition.
  - `src/db/procurementDbMapper.js`, `src/db/importProcurementCrawlGroup.js`, `src/db/importContractPoRecords.js` đổi object key, insert column và SQL query theo tên cột camelCase.
- Cập nhật test liên quan trong `test/**` để xác nhận schema/mapper dùng tên cột mới.

## Kiểm chứng

- Đã rà soát không còn các tên ID snake_case chính trong `src`, `test`, `README.md`, `microservices-pipeline-diagram.html`.
- Đã chạy `npm test`.
- Kết quả: 83 test pass, 0 fail.

## Quyết định kiến trúc

- Chọn đổi thật ở schema/mapper thay vì chỉ đổi trên tài liệu, để tránh tình trạng diagram/README mô tả camelCase nhưng DB import vẫn tạo cột snake_case.
- Trade-off: database đã từng tạo bằng schema cũ sẽ không tự đổi tên cột khi chạy `db:setup`, vì job setup hiện chỉ tạo phần thiếu và không thực hiện migration phá vỡ dữ liệu.

## Rủi ro còn lại

- Nếu môi trường SQL Server đang có bảng cũ với cột snake_case, cần dùng database mới hoặc viết migration rename cột trước khi import lại.
- Các báo cáo lịch sử trong `agents/tasks` có thể vẫn nhắc tên cột cũ theo thời điểm task đó được viết; tài liệu vận hành hiện tại đã được cập nhật ở `README.md` và HTML diagram.
