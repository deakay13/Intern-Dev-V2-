# Báo cáo sửa bảng lỗi HTML và tổng hợp thời gian luồng

## Nội dung đã thay đổi

- Sửa `microservices-pipeline-diagram.html` để bảng `Logic khi gặp lỗi` không bị tràn khỏi khung.
- Bổ sung CSS cho `<code>` và ô bảng để tự xuống dòng với nội dung dài.
- Gắn class riêng `error-table` cho bảng lỗi, chia lại tỷ lệ 3 cột để cột log không đẩy layout ra ngoài.

## File đã chỉnh sửa

- `microservices-pipeline-diagram.html`

## Kiểm tra

- Đã kiểm tra HTML có:
  - `overflow-wrap: anywhere`
  - `.error-table`
  - `<table class="error-table">` tại phần `Logic khi gặp lỗi`
- Đã đọc log RESULT của các luồng để tổng hợp thời gian chạy:
  - `auth-token-redis-2026-06-15T12-37-22-907Z.log`
  - `streaming-bulk-publisher-2026-06-15T12-37-25-672Z.log`
  - `streaming-detail-worker-2026-06-15T12-37-25-695Z.log`
  - `streaming-contractorResult-worker-2026-06-15T12-37-25-726Z.log`
  - `streaming-hoso-worker-2026-06-15T12-37-25-679Z.log`
  - `streaming-hsmt-worker-2026-06-15T12-37-25-766Z.log`
  - `hsmt-extract-offline-2026-06-15T16-45-25-669Z.log`
  - `hsmt-technical-file-download-2026-06-15T17-09-41-783Z.log`
  - `hsmt-technical-file-download-2026-06-15T17-25-51-011Z.log`
- Không chạy `npm test` vì thay đổi lần này chỉ là HTML/CSS tài liệu, không đổi logic runtime.

## Rủi ro còn lại

- Lần `pipeline-full-20260615-193714` có Luồng 5.2 bị dừng bởi lỗi `undici ERR_ASSERTION`, nên thời gian 5.2 trong báo cáo lấy từ các lần chạy lại riêng có RESULT sau đó.
- Nếu bảng được thêm cột mới dài hơn, có thể cần chỉnh lại tỷ lệ cột của `.error-table`.
