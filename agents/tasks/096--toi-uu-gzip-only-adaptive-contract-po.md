# Báo cáo tác vụ: tối ưu gzip-only, adaptive concurrency và Luồng 4

## Mục tiêu

- Chỉ lưu `.gz` khi endpoint thật sự trả `content-encoding: gzip`.
- Không tự nén response JSON/HTML thường thành `.gz`.
- Thêm cơ chế adaptive concurrency cho các luồng tải nhiều request.
- Tối ưu Luồng 4 Hồ Sơ/Contract PO để tải raw gzip xuống file trước rồi mới giải nén/parse từ file.
- Chưa thực hiện DB bulk/staging/MERGE theo yêu cầu; bước đó để sau khi luồng crawl đã chốt ổn định.

## Thay đổi chính

- `src/scan/gzipSupport.js`
  - Thêm `isGzipContentEncoding`.
  - Thêm `assertGzipResponse`.
  - Thêm `requestGzipToFile` để stream response gzip trực tiếp xuống `.gz.tmp`, sau đó rename thành `.gz`.
  - Thêm `runWithAdaptiveConcurrency` để tự tăng concurrency khi chạy ổn và giảm concurrency khi gặp result lỗi.
  - Xóa helper `toGzipBuffer` để không còn đường tự nén lại response không gzip.
- `src/scan/fetchBulkGzip.js`
  - Luồng 2 chỉ lưu page `.gz` nếu response có gzip header.
  - Non-gzip response trở thành retryable error.
- `src/scan/fetchDetailGzip.js`
  - Luồng 3 chỉ lưu detail `.gz` nếu response có gzip header.
  - Thêm adaptive scheduler cho từng group detail.
  - Thêm cooldown ngắn lần đầu bằng `ADAPTIVE_SHORT_COOLDOWN_MS`; nếu lỗi tiếp diễn mới dùng `DETAIL_COOLDOWN_MS`.
  - Nhận diện non-gzip/HTML/429 là tín hiệu bị chặn hoặc cần giảm tốc.
- `src/scan/fetchHoSoGzip.js`
  - Luồng 4 chuyển sang `requestGzipToFile`: tải gzip xuống file trước, rồi đọc/parse JSON từ file.
  - Không parse response Contract PO từ RAM trước khi lưu nữa.
  - Thêm adaptive scheduler cho tải Contract PO list và Contract PO detail.
  - Thêm cooldown ngắn lần đầu bằng `ADAPTIVE_SHORT_COOLDOWN_MS`; nếu lỗi tiếp diễn mới dùng `CONTRACT_PO_COOLDOWN_MS`.
- `src/config/appConfig.js`
  - Thêm cấu hình:
    - `ADAPTIVE_CONCURRENCY`
    - `ADAPTIVE_STABLE_SUCCESSES`
    - `ADAPTIVE_SHORT_COOLDOWN_MS`
- `.env` và `.env.example`
  - Bổ sung 3 biến adaptive.
  - Gỡ `DETAIL_EXTRACT_CHUNK_SIZE` khỏi `.env` vì cấu hình này không còn được đọc.
- `README.md`
  - Cập nhật phần cấu hình và phần tối ưu gzip.
- `test/gzipSupport.test.js`
  - Thêm test cho gzip-only response.
  - Thêm test cho adaptive concurrency tăng/giảm.

## Hành vi sau khi cập nhật

- Nếu endpoint trả gzip:
  - Luồng 2/3 decode JSON để tạo raw/clean và lưu đúng raw gzip server trả về.
  - Luồng 4 lưu raw gzip xuống file trước, sau đó mới giải nén/parse từ file.
- Nếu endpoint trả HTML, JSON thường, hoặc response không có gzip header:
  - Không ghi `.gz` giả.
  - Đánh dấu retryable error.
  - Nếu lặp lại đủ ngưỡng, scheduler giảm concurrency và cooldown ngắn trước.
- Adaptive concurrency không vượt trần cấu hình:
  - Detail không vượt `DETAIL_CONCURRENCY_PER_GROUP`.
  - Contract PO không vượt `CONTRACT_PO_CONCURRENCY`.

## Verification

- Đã chạy syntax check:

```powershell
node --check src/scan/gzipSupport.js
node --check src/scan/fetchBulkGzip.js
node --check src/scan/fetchDetailGzip.js
node --check src/scan/fetchHoSoGzip.js
node --check src/config/appConfig.js
node --check test/gzipSupport.test.js
```

- Đã chạy test:

```powershell
npm test
```

- Kết quả:
  - `41/41` test pass.
  - Không có test fail.

## Quyết định kiến trúc

- Lựa chọn: bắt buộc gzip thật từ source system thay vì fallback tự nén lại.
- Lý do: tránh tốn CPU, tránh file `.gz` giả khi web trả HTML block/JSON thường, và giúp lỗi bị chặn rõ ràng hơn.
- Lựa chọn: áp dụng adaptive concurrency ở tầng orchestration tải detail/Contract PO.
- Lý do: giữ giới hạn an toàn nhưng tự tăng tốc khi ổn định, tự giảm tốc khi có tín hiệu bị chặn.
- Lựa chọn: Luồng 4 tải gzip xuống disk trước khi parse.
- Lý do: Contract PO có response lớn; cách này giảm việc giữ đồng thời raw buffer và decoded buffer trong RAM.
- Trade-off: Luồng 4 sẽ thêm một bước đọc lại file `.gz` sau khi tải, nhưng đổi lại giảm áp lực RAM và đảm bảo raw gzip được lưu trước.
- Rủi ro còn lại: chưa benchmark live sau thay đổi vì không chạy endpoint web trong tác vụ này; cần chạy lại job thực tế để đo tốc độ và tỉ lệ bị chặn.
