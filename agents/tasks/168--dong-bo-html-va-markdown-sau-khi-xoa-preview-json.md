# Task 168 - Đồng bộ HTML và Markdown sau khi xóa preview JSON

## Mục tiêu

Cập nhật `microservices-pipeline-diagram.html` và toàn bộ tài liệu Markdown để đồng bộ với luồng hiện tại: hệ thống không còn dùng preview/mapped JSON làm bước trung gian; DB import đọc trực tiếp NDJSON crawl/raw.

## Thay đổi

- Rà soát `microservices-pipeline-diagram.html`:
  - Luồng 6 được mô tả là mapper nghiệp vụ chạy trong DB import.
  - Không còn mô tả `db:preview:*`, `06-procurement-mapped` hoặc preview DB.
  - Luồng 8 mô tả import trực tiếp từ NDJSON crawl/raw.
- Rà soát `README.md`:
  - Không còn hướng dẫn chạy `db:preview:*`.
  - Không còn nhắc `db:import:procurement-preview`.
  - Không còn nhắc output `06-procurement-mapped`.
- Rà soát các Markdown task report lịch sử:
  - Thêm ghi chú hiện trạng sau Task 167 vào 32 file có nhắc luồng preview/mapped JSON cũ.
  - Giữ nguyên nội dung lịch sử bên dưới để không làm sai bằng chứng công việc đã xảy ra trước đây.

## Trạng thái hiện tại

Luồng đúng hiện tại:

```text
streaming crawl/gzip
-> ghi NDJSON crawl/raw
-> hsmt extract/files nếu có
-> db:setup
-> db:import:procurement đọc trực tiếp NDJSON crawl/raw
-> db:import:contract-po đọc raw Contract PO NDJSON
```

## Kiểm tra

- Đã rà bằng `rg` các cụm cũ trong `README.md`, `microservices-pipeline-diagram.html`, `package.json`, `.env`, `.env.example`, `src`, `test`.
- Không còn tham chiếu vận hành cũ trong code/config/README/HTML.
- Các task report lịch sử còn cụm cũ đều có ghi chú hiện trạng sau Task 167 ở đầu file.

## Rủi ro còn lại

- Các báo cáo lịch sử vẫn giữ nội dung cũ để bảo toàn ngữ cảnh thời điểm viết. Khi cần xem luồng hiện hành, ưu tiên `README.md`, `microservices-pipeline-diagram.html` và Task 167/168.
