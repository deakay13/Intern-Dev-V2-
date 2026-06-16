# Báo cáo task 186 - Fix HSMT files Docker host và không cho Ho-so chặn luồng 5.2

## Vấn đề

- Container `streaming-hoso-worker-service` chạy rất lâu làm pipeline cũ phải chờ Ho-so xong mới chạy `scan:gzip:hsmt:extract` và `scan:gzip:hsmt:files`.
- Luồng 5.2 chạy trong Docker gọi `http://localhost:1234/...`; bên trong container, `localhost` là chính container nên toàn bộ file bị `fetch failed`.
- File HSMT extracted đã là NDJSON lớn, cách đọc toàn bộ vào RAM có thể gây lỗi `Invalid string length`.

## Thay đổi

- Cập nhật `src/microservices/runStreamingDockerPipeline.js` và `src/microservices/runStreamingLocalPipeline.js` để Luồng 5.1/5.2 chạy ngay khi Detail -> HSMT hoàn tất, không chờ Luồng 4 Ho-so drain hết.
- Cập nhật `docker-compose.yml` để riêng `hsmt-files-service` dùng `DOCKER_FILE_DOWNLOAD_BROWSER_PUBLIC_URL`, mặc định `http://host.docker.internal:1234/api/download/file/browser/public?fileId=`.
- Bổ sung biến `DOCKER_FILE_DOWNLOAD_BROWSER_PUBLIC_URL` vào `.env` và `.env.example`.
- Cập nhật `src/scan/downloadHsmtTechnicalFiles.js`:
  - đọc extracted NDJSON bằng stream;
  - ghi danh sách file kỹ thuật ra `technical-requirement-files.ndjson`;
  - cộng dồn summary theo chunk, không giữ toàn bộ kết quả download trong RAM;
  - terminal chỉ in summary ngắn, manifest đầy đủ vẫn ghi ra file.
- Cập nhật `src/logging/jobLogFile.js` để `errorSummary` lấy thêm `error.cause.code` khi có, giúp phân biệt lỗi Docker/host như `ECONNREFUSED`.
- Cập nhật `README.md` và `microservices-pipeline-diagram.html` để mô tả rõ endpoint Docker của Luồng 5.2.

## Kết quả kiểm tra

- `npm test`: pass 100/100.
- `npm run services:build`: build thành công image `msc-pipeline-app:local`.
- Kiểm tra host `localhost:1234`: `TcpTestSucceeded=True`.
- Chạy lại `docker compose run --rm hsmt-files-service`:
  - tổng file match: 3.838;
  - file đã có và skip: 3.693;
  - file tải thêm trong lần resume cuối: 142;
  - file còn fail: 3, đều là HTTP 400 từ endpoint download;
  - tổng file binary hiện có trong `src/data/json/05-hsmt/files/download`: 3.835.
- RabbitMQ sau khi chạy: các queue `detail-tasks`, `contractor-result-tasks`, `hoso-tasks`, `hsmt-tasks` đều `0`.
- Không còn container worker `msc-pipeline-*` đang chạy.

## Rủi ro còn lại

- 3 file HTTP 400 cần kiểm tra riêng theo `fileId` nếu bắt buộc tải đủ tuyệt đối; đây không còn là lỗi Docker host hoặc timeout hàng loạt.
- `DOCKER_FILE_DOWNLOAD_BROWSER_PUBLIC_URL` phụ thuộc service download trên host đang mở cổng `1234`; nếu service đó tắt thì Luồng 5.2 sẽ không tải được file.
