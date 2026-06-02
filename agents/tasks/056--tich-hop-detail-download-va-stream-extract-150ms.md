# Báo cáo tác vụ: tích hợp detail download và stream extract với cấu hình 150ms

## Mục tiêu

- Kết hợp vừa tải detail gzip vừa ghi extracted JSON.
- Giữ nguyên cấu hình giới hạn hiện tại:
  - `DETAIL_REQUEST_DELAY_MS=150`
  - `DETAIL_CONCURRENCY_PER_GROUP=3`
  - `DETAIL_GROUP_PARALLELISM=3`
  - retry/cooldown/timeout như cũ.
- Benchmark lại để xem còn giữ được tốc độ quanh log cũ không.

## Thay đổi code

- Cập nhật `src/scan/fetchDetailGzip.js`:
  - Vẫn tải và lưu raw `.gz`.
  - Decode JSON từ response body đang tải.
  - Ghi stream extracted JSON vào `src/data/json/detail/extracted/*.json.tmp`.
  - Giữ thứ tự record bằng hàng đợi nội bộ trong từng group.
  - Rename `.tmp` thành `.json` khi group hoàn tất không lỗi.
  - Ghi `manifest.json` trong folder extracted.
- Cập nhật `README.md`:
  - `scan:gzip:details` hiện tạo luôn raw gzip và extracted JSON.
  - `scan:gzip:extract` chỉ còn là lệnh rebuild từ gzip khi cần.

## Kiểm chứng code

- Đã chạy `node --check src/scan/fetchDetailGzip.js`: pass.
- Đã chạy `npm test`: 12 test pass.

## Benchmark

- Đã xóa runtime `.json` và `.gz`.
- Đã chạy:
  - `npm run auth:token`
  - `npm run scan:gzip:bulk`
  - `npm run scan:gzip:details`

## Kết quả benchmark

- Bulk:
  - Log: `bulk-gzip-2026-06-01T13-33-07-461Z.log`
  - Thời gian: `0.341 phút`
  - Records: `10000`
- Detail vừa tải vừa extract:
  - Log: `detail-gzip-2026-06-01T13-33-49-973Z.log`
  - Thời gian: `20.207 phút`
  - Fetched: `10000/10000`
  - Failed: `0`
  - Skipped: `0`
  - Extracted: `10000/10000`

## Output đã kiểm tra

- `src/data/json/detail/extracted/ttc-ldt.json`: `8081` rows.
- `src/data/json/detail/extracted/ttc-vk-adb.json`: `6` rows.
- `src/data/json/detail/extracted/detail.json`: `1913` rows.
- `src/data/json/detail/extracted/manifest.json`: `records=10000`, `extracted=10000`.

## Đánh giá

- Với `150ms/3`, luồng vừa tải vừa extract vẫn giữ tốc độ gần như log cũ.
- Tổng bulk + detail khoảng `20.548 phút`.
- Không còn cần chạy `scan:gzip:extract` ngay sau `scan:gzip:details` nếu job detail đã hoàn tất không lỗi.
