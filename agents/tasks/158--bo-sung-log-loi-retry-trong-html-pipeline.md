# Bổ sung log lỗi và retry trong HTML pipeline

## Yêu cầu

Bổ sung phần mô tả log và terminal progress khi gặp lỗi cho từng luồng trong `microservices-pipeline-diagram.html`.

## Thay đổi đã thực hiện

- Thêm bảng `Log và terminal progress khi lỗi/retry` trong phần log của HTML.
- Bổ sung mẫu terminal một dòng và mẫu log file cho các tình huống:
  - Luồng 1 lỗi capture token hoặc ghi Redis.
  - Luồng 2 lỗi smart-search page.
  - Luồng 3.1 detail retry và fail sau max attempt.
  - Luồng 3.2 contractor-result retry.
  - Luồng 4 Contract PO retry.
  - Luồng 5 HSMT retry do non-gzip hoặc HTTP 500.
  - Luồng 5.1 lỗi giải nén gzip.
  - Luồng 5.2 lỗi tải file kỹ thuật.
  - Luồng 6/7/8 lỗi DB/FK/transaction.
- Thêm class CSS `.subheading` thay cho inline style.

## File đã thay đổi

- `microservices-pipeline-diagram.html`
- `agents/tasks/158--bo-sung-log-loi-retry-trong-html-pipeline.md`

## Kiểm tra

- Đã kiểm tra bằng `rg` các nội dung mới:
  - `Log và terminal progress khi lỗi/retry`
  - `failure-counted`
  - `hsmt failed with non-gzip`
  - `db import failed`

## Rủi ro còn lại

- Không có thay đổi logic runtime.
- Không chạy `npm test` vì đây là cập nhật tài liệu HTML tĩnh.
