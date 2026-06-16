# Cập nhật HTML luồng 1 đến 8 rõ ràng

## Mục tiêu

Cập nhật `microservices-pipeline-diagram.html` để nhìn rõ toàn bộ đường chạy từ Luồng 1 tới Luồng 8, phân biệt rõ `pipeline:full` với `services:streaming`, và thể hiện đầy đủ input/output/điều kiện chuyển bước.

## Thay đổi chính

- Thêm section `Bản đồ luồng end-to-end từ 1 tới 8` ở đầu HTML:
  - Luồng 1 Auth.
  - Luồng 2 Smart-search.
  - Luồng 3.1 Detail.
  - Luồng 3.2 Contractor-result.
  - Luồng 4 Contract PO.
  - Luồng 5 HSMT.
  - Luồng 5.1 Extract HSMT.
  - Luồng 5.2 File kỹ thuật.
  - Luồng 6 Mapper.
  - Luồng 7 DB setup.
  - Luồng 8 DB import.
  - Luồng 8.1 Cleanup gzip sau import thành công.
- Cập nhật card lệnh chính:
  - `npm run pipeline:full` là đường chạy từ 1 tới 8.
  - `npm run services:streaming` chỉ là crawl từ 1 tới 5.2.
- Cập nhật SVG command box:
  - `pipeline:full = 1 -> 8`.
  - `services:streaming = 1 -> 5.2`.
- Sửa mũi tên phụ thuộc trong SVG để `Hoso Extract` và `HSMT Files` đi về `Mapping + DB`.
- Thay bảng `Luồng chính từ 1 đến 8` thành bảng chi tiết hơn:
  - Luồng.
  - Lệnh/script.
  - Input chính.
  - Output chính.
  - Điều kiện chuyển bước.
- Giữ đồng bộ với các thay đổi NDJSON mới:
  - Smart-search raw gom một file `smart-search-pages.raw.ndjson`.
  - HSMT file chunks gom một file `technical-requirement-file-chunks.ndjson`.
  - Contract PO source là `contract-source.ndjson`.

## File đã thay đổi

- `microservices-pipeline-diagram.html`

## Đã kiểm tra

- Rà HTML xác nhận có các mục mới:
  - `Bản đồ luồng end-to-end từ 1 tới 8`.
  - `pipeline:full = 1 -> 8`.
  - `services:streaming = 1 -> 5.2`.
  - Bảng có `Input chính`, `Output chính`, `Điều kiện chuyển bước`.
- Rà HTML xác nhận không còn các đường dẫn legacy gây hiểu nhầm:
  - `contract-source.json`.
  - `contract-list-source.json`.
  - `chunks/*.json`.
  - `page-xxxx.ndjson`.

## Rủi ro còn lại

- Đây là thay đổi tài liệu HTML, không thay đổi logic chạy pipeline.
- Chưa chạy lại pipeline hoặc Docker vì yêu cầu chỉ cập nhật HTML/sơ đồ.
