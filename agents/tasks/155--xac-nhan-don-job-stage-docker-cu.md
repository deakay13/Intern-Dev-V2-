# Báo cáo xác nhận dọn job-stage Docker cũ

## Mục tiêu

- Kiểm tra lại xem đường Docker job-stage cũ còn tồn tại trong luồng chính không.
- Dọn nốt tên profile Docker dễ gây hiểu nhầm.

## Kết quả kiểm tra

- `package.json` không còn:
  - `services:pipeline`
  - `services:pipeline:skip-files`
  - `services:pipeline:download-files`
- `src/microservices/runDockerPipeline.js` đã bị xóa.
- `docker-compose.yml` không còn các service job-stage cũ:
  - `bulk-scan-service`
  - `detail-scan-service`
  - `hsmt-service`
- `docker-compose.yml` chỉ còn các service streaming chính và hạ tầng Redis/RabbitMQ.

## Thay đổi bổ sung

- Đổi profile Docker app service từ `pipeline` sang `streaming` để tránh nhầm với job-stage cũ.

## Kiểm chứng

Đã chạy:

```powershell
docker compose config --quiet
rg -n 'services:pipeline|runDockerPipeline|job-stage|bulk-scan-service|detail-scan-service|hsmt-service|profiles: \["pipeline"\]' package.json docker-compose.yml README.md microservices-pipeline-diagram.html src/microservices
```

Kết quả:

- `docker compose config --quiet`: pass.
- Không còn lệnh/service job-stage cũ.
- Chỉ còn một dòng trong `microservices-pipeline-diagram.html` nói rõ rằng không còn đường job-stage Docker cũ; đây là dòng giải thích, không phải cấu hình chạy.

## Ghi chú

- Các script local `scan:gzip:*` vẫn được giữ vì chúng phục vụ chạy local, extract offline, recovery, tải file HSMT và mapping/import sau crawl. Đây không phải Docker job-stage cũ.
