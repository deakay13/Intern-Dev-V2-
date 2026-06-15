# Báo cáo build lại Docker image sau thay đổi batch HSMT

## Mục tiêu

- Cập nhật Docker image theo code mới của Luồng 5 nhận batch từ Luồng 3.1.
- Chỉ build image, không chạy Docker pipeline/container.

## Thao tác

- Chạy `npm run services:build`.
- Lần đầu Docker API chưa sẵn sàng vì Docker Desktop/daemon chưa chạy.
- Khởi động Docker Desktop ở nền.
- Đợi Docker daemon sẵn sàng.
- Chạy lại `npm run services:build`.

## Kết quả

- Build thành công image:

```text
msc-pipeline-app:local
```

- Image sau build:

```text
Repository: msc-pipeline-app
Tag: local
Image ID: 7e20e7cbc5b8
Created At: 2026-06-12 02:00:33 +0700
Size: 486MB
```

## Kiểm tra không chạy pipeline

- `docker compose ps -a` không có job container nào đang chạy.
- Chỉ thấy hạ tầng cũ:
  - `msc-rabbitmq`: exited.
  - `msc-redis`: exited.

## Rủi ro còn lại

- Chưa chạy thử pipeline streaming với image mới vì yêu cầu hiện tại chỉ build Docker.
- Docker Desktop đã được khởi động để phục vụ build; các container job không được start.
