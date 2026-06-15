# Giảm delay Luồng 4 xuống 150ms

## Mục tiêu

Đồng bộ nhịp gọi endpoint của Luồng 4 với Luồng 3 vì Luồng 3 đang chạy ổn định ở `150ms`.

## Thay đổi đã thực hiện

- Cập nhật `.env`:
  - Thêm cấu hình Contract PO rõ ràng.
  - Đặt `CONTRACT_PO_REQUEST_DELAY_MS=150`.

- Cập nhật `.env.example`:
  - Đổi `CONTRACT_PO_REQUEST_DELAY_MS=300` thành `150`.

- Cập nhật `src/config/appConfig.js`:
  - Default `contractPoRequestDelayMs` đổi từ `300` sang `150`.

- Cập nhật `README.md`:
  - Cấu hình Luồng 4 ghi `CONTRACT_PO_REQUEST_DELAY_MS=150`.
  - Ghi chú Luồng 4 chạy list/detail với concurrency 3 và delay 150ms.

## Lưu ý vận hành

Hiện Luồng 4 chưa tách biến riêng cho list và detail. Vì vậy `CONTRACT_PO_REQUEST_DELAY_MS=150` đang áp dụng chung cho:

- Pha list `list-contract-for-po?token=`.
- Pha detail `detail-by-id-for-po?token=`.

Nếu sau này đổi sang pipeline queue chạy list/detail song song, có thể tách tiếp thành:

- `CONTRACT_PO_LIST_REQUEST_DELAY_MS`.
- `CONTRACT_PO_DETAIL_REQUEST_DELAY_MS`.

## Xác minh

Đã kiểm tra cấu hình hiệu lực:

- `detailRequestDelayMs=150`.
- `contractPoConcurrency=3`.
- `contractPoRequestDelayMs=150`.
- `contractPoForceRefresh=false`.

Đã chạy:

```powershell
npm test
```

Kết quả:

- 47 test pass.
- 0 test fail.

## Rủi ro còn lại

- Chưa chạy live benchmark lại Luồng 4 với delay mới. Nếu website bắt đầu retry/chặn, cần tăng lại lên `200ms` hoặc `300ms`, hoặc thêm giới hạn tổng request khi triển khai pipeline queue.
