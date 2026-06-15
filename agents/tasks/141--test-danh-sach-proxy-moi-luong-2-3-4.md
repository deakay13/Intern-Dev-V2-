# Test danh sách proxy mới cho luồng 2, 3, 4

## Mục tiêu

- Kiểm tra danh sách proxy HTTP mới do người dùng cung cấp.
- Xác định proxy nào chạy được luồng 2, luồng 3 và luồng 4 bằng token chung hiện tại.
- Không ghi token/cookie ra log báo cáo.

## Cách kiểm tra

Sử dụng script probe đã có:

```bash
node src/microservices/probeProxyShareToken.js --proxies=<proxy-list> --flows=2 --timeout=6000
node src/microservices/probeProxyShareToken.js --proxies=<proxy-list-da-qua> --flows=2,3,4 --timeout=10000
```

Vòng 1 kiểm tra nhanh luồng 2 để lọc proxy sống.
Vòng 2 kiểm tra đầy đủ luồng 2, 3 và 4 với các proxy có tín hiệu tốt.
Các proxy timeout ở vòng 1 được retry luồng 2 với timeout `12000ms`.

## Kết quả

### Proxy đạt đủ luồng 2, 3, 4

- `http://113.160.132.26:8080`
  - Luồng 2 smart-search: `200`, gzip.
  - Luồng 3 detail mẫu `IB2600216558`: `200`, gzip.
  - Luồng 4 hoso mẫu `IB2600255099`: `200`, gzip.

### Proxy chạy được một phần nhưng chưa đủ ổn định

- `http://137.59.47.73:3128`
  - Vòng 1 luồng 2: có lúc `200`, gzip.
  - Vòng xác nhận luồng 2: timeout.
  - Luồng 3: `200`, gzip.
  - Luồng 4: `200`, gzip.
  - Kết luận: không nên dùng cho luồng 2 tải thật; có thể để pool dự phòng riêng cho luồng 3/4 nếu chấp nhận retry.

### Proxy không đạt luồng 2

- `http://14.160.32.35:80`: proxy tunneling trả `400`.
- `http://14.224.144.19:443`: proxy tunneling trả `400`.
- `http://45.117.170.147:8000`: timeout, retry vẫn timeout.
- `http://171.255.206.173:80`: proxy tunneling trả `404`.
- `http://112.213.87.154:8080`: proxy tunneling trả `400`.
- `http://103.179.190.121:443`: timeout, retry vẫn timeout.
- `http://118.69.134.82:8080`: proxy tunneling trả `400`.
- `http://222.255.238.159:80`: proxy tunneling trả `405`.
- `http://210.211.113.34:80`: proxy tunneling trả `400`.
- `http://163.44.207.190:443`: proxy tunneling trả `400`.
- `http://221.132.18.38:80`: proxy tunneling trả `400`.
- `http://171.244.46.40:8080`: proxy tunneling trả `400`.
- `http://115.75.184.174:8080`: timeout/connect timeout.
- `http://113.164.94.145:1001`: proxy tunneling trả `400`.
- `http://42.119.210.204:80`: proxy tunneling trả `404`.
- `http://222.255.139.203:80`: proxy tunneling trả `503`.
- `http://14.241.121.253:80`: proxy tunneling trả `400`.
- `http://14.225.53.38:8001`: proxy tunneling trả `400`.

## Kết luận

- Trong danh sách mới, proxy nên đưa vào pool chính hiện tại là `http://113.160.132.26:8080`.
- `http://137.59.47.73:3128` không đủ ổn định cho luồng 2, nhưng có thể giữ làm proxy dự phòng cho luồng 3/4 nếu Proxy Manager có health check và retry.
- Các proxy còn lại không nên đưa vào pool chạy thật vì lỗi CONNECT/tunneling hoặc timeout.

## Rủi ro còn lại

- Proxy công khai thay đổi trạng thái rất nhanh; cần probe lại trước mỗi đợt chạy lớn.
- Chưa kiểm tra tải concurrency cao, mới kiểm tra request mẫu từng luồng.
