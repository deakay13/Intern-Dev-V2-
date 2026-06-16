# Báo cáo task 187 - Làm phẳng cấu trúc download HSMT files

## Yêu cầu

Đổi cấu trúc file tải về của Luồng 5.2 để không tạo thư mục con theo từng `notifyNo`.

## Thay đổi

- Cập nhật `src/scan/downloadHsmtTechnicalFiles.js`:
  - đường dẫn cũ: `05-hsmt/files/download/{group}/{notifyNo}/{fileName}__{fileId}.{ext}`;
  - đường dẫn mới: `05-hsmt/files/download/{group}/{notifyNo}__{fileName}__{fileId}.{ext}`.
- Export `outputPathForFile()` để test trực tiếp cấu trúc path.
- Cập nhật `test/downloadHsmtTechnicalFiles.test.js` để khóa behavior lưu file trực tiếp dưới thư mục nhóm.
- Cập nhật `src/microservices/pipelineTopology.js`, `README.md`, `microservices-pipeline-diagram.html` để mô tả cấu trúc mới.
- Migrate runtime file đã tải:
  - di chuyển 3.835 file từ folder `download/{group}/{notifyNo}/...` sang `download/{group}/{notifyNo}__...`;
  - xóa các thư mục `IB...` rỗng sau khi di chuyển.

## Kiểm tra

- `npm test`: pass 101/101.
- `npm run services:build`: build Docker image `msc-pipeline-app:local` thành công.
- Chạy lại `docker compose run --rm hsmt-files-service`:
  - `totalFiles`: 3.838;
  - `downloaded`: 0;
  - `skipped`: 3.835;
  - `failed`: 3 HTTP 400 như lần trước;
  - chứng minh path mới đã nhận ra file đã tải và không tải lại.
- Kiểm tra thư mục download:
  - còn 3.835 file;
  - không còn thư mục con `IB...` dưới `download`.

## Rủi ro còn lại

- 3 file HTTP 400 vẫn là lỗi từ endpoint download/fileId, không liên quan cấu trúc thư mục.
