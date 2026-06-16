# Bổ sung sơ đồ cấu trúc thư mục data trong HTML

## Mục tiêu

Bổ sung sơ đồ cây thư mục `src/data` vào `microservices-pipeline-diagram.html`, mỗi folder/file có mô tả chức năng ngay bên cạnh để dễ hiểu dữ liệu runtime được tạo bởi luồng nào và dùng làm gì.

## Thay đổi chính

- Thêm CSS cho sơ đồ cây thư mục:
  - `.folder-diagram`
  - `.folder-row`
  - `.folder-path`
  - `.folder-desc`
  - các mức thụt dòng `.folder-l1` tới `.folder-l4`.
- Thêm sơ đồ cây trong section `Cấu trúc thư mục runtime trong src/data`.
- Mô tả cụ thể:
  - `src/data/json/00-scheduler`: lock scheduler.
  - `01-auth/runtime-token.json`: token/cookie fallback.
  - `02-smart-search`: gzip page, raw page tổng hợp, filtered, detail input, Contract PO source.
  - `03-detail`: detail và contractor-result.
  - `04-ho-so`: Contract PO list/detail.
  - `05-hsmt`: HSMT gzip/raw/clean/extracted, file kỹ thuật, chunk NDJSON, file download.
  - `src/data/log/*.log`: log bền vững từng job.
- Giữ đúng format runtime mới:
  - `smart-search-pages.raw.ndjson`.
  - `contract-source.ndjson`.
  - `contract-list-source.ndjson`.
  - `technical-requirement-file-chunks.ndjson`.

## File đã thay đổi

- `microservices-pipeline-diagram.html`

## Đã kiểm tra

- Rà HTML xác nhận đã có section sơ đồ cây thư mục.
- Rà HTML xác nhận không còn path legacy gây hiểu nhầm:
  - `contract-source.json`
  - `contract-list-source.json`
  - `chunks/*.json`
  - `page-xxxx.ndjson`

## Rủi ro còn lại

- Đây là thay đổi tài liệu/HTML, không thay đổi logic chạy pipeline.
