# Báo cáo tác vụ: bỏ script lọc extracted tạm thời

## Mục tiêu

- Bỏ script lọc extracted khỏi workflow vì người dùng chỉ cần lọc để xem thử.

## Thay đổi

- Xóa `src/scan/filterExtractedDetailFields.js`.
- Xóa script `scan:gzip:filter-extracted` khỏi `package.json`.
- Xóa mô tả script khỏi `README.md`.

## Kiểm chứng

- Đã kiểm tra file script không còn tồn tại.
- Đã chạy `npm test`: 12 test pass.

## Ghi chú

- Các file `*-filtered.json` đã tạo trong runtime vẫn được giữ lại để người dùng xem.
