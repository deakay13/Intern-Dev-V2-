# Kiểm tra token chung qua proxy cho luồng 2, 3, 4

## Mục tiêu

- Kiểm tra token trong `src/data/json/01-auth/runtime-token.json` có dùng chung được khi request đi qua proxy hay không.
- Chạy thử request mẫu của luồng 2, luồng 3 và luồng 4 qua proxy HTTP.
- Không ghi token/cookie ra báo cáo và không tạo dữ liệu runtime mới.

## Thay đổi đã thực hiện

- Thêm script probe: `src/microservices/probeProxyShareToken.js`.
  - Đọc token chung từ runtime token hiện tại.
  - Dùng payload thật của luồng 2, luồng 3 và luồng 4.
  - Hỗ trợ chạy qua proxy bằng `--proxy=` hoặc chạy trực tiếp bằng `--direct`.
  - Có timeout cứng, `AbortController` và hủy proxy agent sau mỗi request để tránh proxy chết làm treo tiến trình.
- Bổ sung script npm: `proxy:probe`.
- Export `buildPayload` trong `src/scan/fetchBulkGzip.js` để probe dùng đúng payload smart-search hiện tại thay vì copy lại logic.

## Kết quả kiểm tra

### Chạy trực tiếp không proxy

Token hiện tại còn hợp lệ khi chạy từ IP máy:

- Luồng 2 smart-search: `200`, gzip, khoảng `19788` bytes.
- Luồng 3 detail mẫu `IB2600216558`: `200`, gzip, khoảng `2437` bytes.
- Luồng 4 hoso mẫu `IB2600255099`: `200`, gzip, khoảng `22` bytes.

### Chạy qua proxy HTTP

Proxy dùng được đầy đủ:

- `http://113.160.132.26:8080`
  - Luồng 2: `200`, gzip.
  - Luồng 3: `200`, gzip.
  - Luồng 4: `200`, gzip.
  - Lần đầu luồng 2 có lỗi socket bị đóng, retry lại chạy được, nên proxy này có dao động nhưng token share được.

Proxy chưa ổn định hoặc không nên dùng cho tải thật:

- `http://103.28.37.131:3128`
  - Luồng 2 timeout.
  - Luồng 3 timeout.
  - Luồng 4 timeout.
- `http://137.59.47.73:3128`
  - Luồng 2 timeout.
  - Luồng 3 timeout.
  - Luồng 4 chạy được `200`, gzip.
- `http://14.225.240.23:8562`
  - Luồng 2 bị abort/timeout.
  - Luồng 3 timeout.
  - Luồng 4 chạy được `200`, gzip.

## Kết luận

- Token public hiện tại có thể share qua proxy, ít nhất đã xác nhận đầy đủ với `http://113.160.132.26:8080`.
- Các proxy miễn phí còn lại quá chập chờn, không phù hợp để tăng request cho luồng thật.
- Nếu đưa Proxy Manager vào chạy thật, chỉ nên nhận proxy vào pool sau khi probe đủ luồng cần chạy trả `200 gzip`.

## Lệnh kiểm tra lại

```bash
npm run proxy:probe -- --direct --flows=2,3,4 --timeout=10000
npm run proxy:probe -- --proxy=http://113.160.132.26:8080 --flows=2,3,4 --timeout=12000
```

## Xác minh

- `node --check src/microservices/probeProxyShareToken.js`: đạt.
- `npm test`: đạt, `67/67` test pass.

## Rủi ro còn lại

- Proxy công khai có thể chết hoặc đổi trạng thái bất cứ lúc nào, nên kết quả này chỉ phản ánh thời điểm kiểm tra.
- Chưa test tải full concurrency qua proxy; mới probe một request mẫu cho từng luồng.
