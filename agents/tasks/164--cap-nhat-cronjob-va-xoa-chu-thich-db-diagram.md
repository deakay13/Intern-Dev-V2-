# Báo cáo task 164 - Cập nhật CronJob và xóa chú thích DB diagram

## Mục tiêu

- Xóa khung chú thích trong SVG database diagram theo yêu cầu.
- Kiểm tra hệ thống đã có CronJob thật hay chưa.
- Cập nhật thông tin CronJob/Scheduler vào `microservices-pipeline-diagram.html`.

## Thay đổi

- `microservices-pipeline-diagram.html`
  - Xóa block trong SVG có nội dung `Database relationship: parent table -> child table`.
  - Kéo nhóm node database diagram lên để không còn khoảng trắng lớn phía trên.
  - Thêm section `CronJob / Scheduler` mô tả:
    - Có cấu hình scheduler trong `src/config/appConfig.js`.
    - Có node `Scheduler` trong topology.
    - Chưa có runner thật kiểu `scheduler:start`.
    - Chưa có `src/pipeline/runPipeline.js`.
    - Chưa có service scheduler trong `docker-compose.yml`.
    - Hiện đang chạy thủ công bằng `npm run services:streaming`.
    - Nếu cần chạy định kỳ ngay thì dùng Windows Task Scheduler/Linux cron/CI gọi script.
    - Nếu muốn CronJob nội bộ thì cần bổ sung scheduler service có lock/runId để tránh chạy chồng.

## Kết luận CronJob hiện tại

CronJob chưa được triển khai thành service chạy nền thật. Repo mới có cấu hình và mô tả kiến trúc:

- `SCHEDULER_ENABLED=false`
- `SCHEDULER_CRON=0 1 * * *`
- `SCHEDULER_TIMEZONE=Asia/Ho_Chi_Minh`

## Kiểm chứng

- Đã rà bằng `rg` các từ khóa `cron`, `scheduler`, `runPipeline`.
- Đã kiểm tra `src/config/appConfig.js`, `src/microservices/pipelineTopology.js`, `docker-compose.yml`.
- Đã xác nhận HTML không còn đoạn chú thích database trong SVG và đã có section CronJob/Scheduler.

## Rủi ro còn lại

- Chưa triển khai CronJob thật vì yêu cầu hiện tại là kiểm tra và cập nhật tài liệu HTML.
