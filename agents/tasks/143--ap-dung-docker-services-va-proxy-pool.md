# Áp dụng Docker services và proxy pool

## Mục tiêu

Áp dụng danh sách proxy đang hoạt động vào cấu hình local, đồng thời bổ sung Docker Compose services để pipeline có thể chạy theo mô hình gần microservices hơn: mỗi luồng là một service/job riêng, dùng chung dữ liệu runtime trong `src/data`.

## Quyết định kiến trúc

- Chọn Docker Compose job services ở bước này thay vì tách ngay thành worker RabbitMQ đầy đủ.
- Lý do: code scan hiện vẫn đang trao đổi dữ liệu qua JSON/gzip runtime ổn định; chuyển từng luồng thành service riêng giúp chạy song song phần có thể song song mà không thay đổi chức năng crawl hiện có.
- Trade-off: RabbitMQ/Redis đã được dựng và inject URL vào container, nhưng chưa thay thế file queue bằng task queue thật.
- Rủi ro còn lại: khi muốn scale nhiều instance cùng một service, cần bổ sung khóa phân phối task qua RabbitMQ/Redis để tránh 2 container ghi cùng một file gzip/JSON.

## Thay đổi đã thực hiện

- Thêm `Dockerfile` để build image app Node.js dùng chung cho các service pipeline.
- Mở rộng `docker-compose.yml` với các service:
  - `auth-service`
  - `bulk-scan-service`
  - `detail-scan-service`
  - `hoso-service`
  - `hsmt-service`
  - `hsmt-extract-service`
  - `hsmt-file-service`
- Các service dùng chung image `msc-pipeline-app:local`, mount `./src/data:/app/src/data`, đọc `.env`, và phụ thuộc RabbitMQ/Redis healthy.
- Thêm `src/microservices/runDockerPipeline.js` để orchestration theo thứ tự:
  - dựng `rabbitmq` và `redis`
  - chạy `auth-service`
  - chạy `bulk-scan-service`
  - chạy song song `detail-scan-service` và `hoso-service`
  - chạy `hsmt-service`
  - chạy `hsmt-extract-service`
  - chạy `hsmt-file-service` dạng dry-run mặc định, hoặc tải thật khi dùng `--download-files`
- Bổ sung script trong `package.json`:
  - `services:build`
  - `services:pipeline`
  - `services:pipeline:skip-files`
  - `services:pipeline:download-files`
- Cập nhật README phần Docker Compose Services và cách chạy.
- Cập nhật `.env` local để đưa proxy pool đã cung cấp vào các pool detail/contractor-result/contract-po; không ghi credential proxy vào tài liệu.

## Cấu hình proxy

- Giữ Luồng 1, Luồng 2, Luồng 5 và tải file HSMT đi trực tiếp bằng IP máy theo `PROXY_DIRECT_FLOW_KEYS`.
- Dùng proxy pool cho các luồng tải nhiều request hơn:
  - Luồng 3 detail
  - Luồng 3.2 contractor-result
  - Luồng 4 Contract PO
- Nếu cần cho Luồng 2 hoặc Luồng 5 chạy qua proxy, chỉ cần bỏ flow tương ứng khỏi `PROXY_DIRECT_FLOW_KEYS` và điền pool riêng.

## File đã thay đổi

- `Dockerfile`
- `docker-compose.yml`
- `package.json`
- `README.md`
- `src/microservices/runDockerPipeline.js`
- `.env` local runtime, không commit secret

## Kiểm chứng

Đã chạy:

```powershell
node --check src/microservices/runDockerPipeline.js
docker compose config --quiet
npm test
npm run services:build
docker compose run --rm auth-service node --check src/microservices/runDockerPipeline.js
docker compose ps
```

Kết quả:

- Script Docker pipeline hợp lệ cú pháp.
- Docker Compose parse cấu hình hợp lệ.
- Test suite pass: 70 pass, 0 fail.
- Image `msc-pipeline-app:local` build thành công.
- Container service app start được trong network Compose.
- RabbitMQ và Redis đang healthy.

## Cách chạy đề xuất

Build image:

```powershell
npm run services:build
```

Chạy pipeline Docker nhưng bỏ qua bước tải file HSMT:

```powershell
npm run services:pipeline:skip-files
```

Chạy pipeline Docker và chỉ dry-run danh sách file HSMT:

```powershell
npm run services:pipeline
```

Chạy pipeline Docker và tải file HSMT thật:

```powershell
npm run services:pipeline:download-files
```

## Rủi ro còn lại

- Đây chưa phải mô hình queue-worker đầy đủ; RabbitMQ/Redis mới là hạ tầng sẵn để nâng cấp.
- `src/data` vẫn là vùng chia sẻ giữa container và host, nên không nên scale nhiều container cùng ghi một output trước khi có khóa task.
- Proxy pool đã được cấu hình theo thông tin người dùng cung cấp; cần theo dõi log thực tế để loại proxy chậm hoặc bị chặn.
