# Sắp xếp proxy và thêm health/cooldown

## Bối cảnh

Người dùng yêu cầu sắp xếp lại proxy theo độ trễ thấp nhất và thêm cơ chế health/cooldown để hạn chế timeout dây chuyền trong Luồng 3, 3.2 và 4.

## Thay đổi đã thực hiện

- Sắp xếp lại proxy active trong `.env` theo latency đã đo:
  1. `142.111.67.146:5611`
  2. `191.96.254.138:6185`
  3. `104.239.107.47:5699`
  4. `64.137.96.74:6641`
  5. `84.247.60.125:6095`
  6. `198.105.121.200:6462`
  7. `38.154.185.97:6370`
  8. `209.127.138.10:5784`
  9. `38.154.203.95:5863`
- Loại `31.58.9.4:6077` khỏi pool active vì đo lỗi `UND_ERR_ABORTED`.
- Thêm cấu hình `PROXY_MANAGER_FAILURE_THRESHOLD=2`.
- Thêm health state trong `localProxyRouter`:
  - Proxy lỗi retryable sẽ tăng failure count.
  - Đủ ngưỡng lỗi thì cooldown theo `PROXY_MANAGER_DEFAULT_COOLDOWN_MS`.
  - Router bỏ qua proxy đang cooldown.
  - Nếu tất cả proxy đều cooldown thì fallback direct để tránh timeout dây chuyền.
  - Request thành công sẽ reset failure/cooldown của proxy.
- Gắn health signal vào `gzipSupport`:
  - Request thành công gọi `recordProxySuccess`.
  - Lỗi retryable/status retryable gọi `recordProxyFailure`.
- Cập nhật `README.md` và `microservices-pipeline-diagram.html`.
- Bổ sung test cho proxy cooldown/skip.

## File đã thay đổi trong task này

- `.env`
- `.env.example`
- `src/config/appConfig.js`
- `src/microservices/localProxyRouter.js`
- `src/scan/gzipSupport.js`
- `test/localProxyRouter.test.js`
- `test/runtimeOutputPaths.test.js`
- `README.md`
- `microservices-pipeline-diagram.html`

## Xác minh

- `npm test`: 100/100 test pass.
- `npm run services:build`: build Docker image `msc-pipeline-app:local` thành công.
- `docker compose ps`: không có container nào đang chạy sau build.

## Rủi ro còn lại

- Chưa chạy lại full pipeline sau thay đổi này.
- Health/cooldown hiện lưu trong memory của từng worker process; khi worker/container restart thì trạng thái proxy health reset.
- Cơ chế này giảm khả năng dính proxy lỗi, nhưng không loại bỏ hoàn toàn retry nếu endpoint nguồn chậm hoặc proxy bị nghẽn đồng loạt.
