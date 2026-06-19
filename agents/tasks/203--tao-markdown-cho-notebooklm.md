# Báo cáo task: Tạo Markdown cho NotebookLM

## Nội dung đã làm

- Tạo file `notebooklm-pipeline-summary.md` ở thư mục gốc repository.
- Chuyển nội dung chính từ `microservices-pipeline-diagram.html` sang Markdown thuần để NotebookLM đọc, lập chỉ mục và trích dẫn dễ hơn.
- Tài liệu mới gom các phần chính: mục đích pipeline, hạ tầng runtime, từng luồng 1-8, cấu trúc `src/data`, quy tắc gzip/NDJSON, scheduler, logging, xử lý lỗi, database đích và mapping nguồn sang DB.

## File đã thay đổi

- `notebooklm-pipeline-summary.md`
- `agents/tasks/203--tao-markdown-cho-notebooklm.md`

## Kiểm tra

- Không chạy `npm test` vì thay đổi chỉ là tài liệu Markdown, không thay đổi code hoặc hành vi runtime.
- Đã đối chiếu nội dung với các phần chính trong `microservices-pipeline-diagram.html`.

## Rủi ro còn lại

- Tài liệu Markdown là bản tổng hợp từ HTML tại thời điểm tạo file. Nếu HTML pipeline tiếp tục thay đổi, cần cập nhật lại file Markdown để NotebookLM không đọc thông tin cũ.
