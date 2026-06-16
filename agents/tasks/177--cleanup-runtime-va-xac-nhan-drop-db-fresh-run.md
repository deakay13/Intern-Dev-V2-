# Báo cáo task 177 - Cleanup runtime và xác nhận drop database cho fresh run

## Mục tiêu

Kiểm tra và dọn dữ liệu runtime JSON/GZIP/file tải về, đồng thời xác nhận database đích đã được drop để chuẩn bị chạy lại từ đầu.

## Thay đổi đã thực hiện

- Rà `src/data/**` trước khi dọn.
- Xoá sạch nội dung `src/data/json`.
- Giữ lại thư mục `src/data/json` vì đây là runtime root được code dùng và sẽ được các luồng tự tạo lại cấu trúc con khi chạy.
- Không xoá `src/data/log` để giữ dấu vết vận hành cũ; log không ảnh hưởng fresh run và đã có cron/log cleanup riêng.
- Kiểm tra database theo `DB_DATABASE=WareHouseV2`.
- Database `WareHouseV2` không tồn tại sẵn nên không cần drop thêm.
- Xác nhận Docker Compose hiện không có container đang chạy.

## Kết quả xác nhận

- `src/data/json`: sạch.
- Runtime crawl còn lại trong `src/data`: không có `.json`, `.ndjson`, `.gz`, `.pdf`, `.doc`, `.docx`, `.xlsx`, `.zip`.
- Database `WareHouseV2`: `exists=false`.
- Docker Compose: không có container đang chạy.

## Lưu ý vận hành

Hệ thống đã sẵn sàng cho fresh run. Khi chạy lại full pipeline, các luồng sẽ tạo lại token, gzip, NDJSON, file tải về và database/schema/import từ đầu.

## Rủi ro còn lại

- Chưa xoá log cũ trong `src/data/log` để tránh mất audit trail. Nếu cần màn hình log hoàn toàn sạch cho benchmark, có thể xoá riêng log trước khi chạy.
- Chưa chạy pipeline crawl/import trong task này; chỉ chuẩn bị trạng thái sạch để người vận hành bắt đầu chạy.
