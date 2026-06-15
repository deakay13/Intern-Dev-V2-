# Báo cáo task 098 - Bổ sung log chunk gzip theo ID

## Mục tiêu

- Khi các luồng tải gzip chạy, log phải thể hiện rõ từng chunk đang ghi nhận bao nhiêu file gzip.
- Log phải có danh sách ID và tên file gzip tương ứng để dễ theo dõi tiến độ tải.

## Thay đổi đã thực hiện

- Bổ sung `createGzipChunkLogger` trong `src/logging/jobLogFile.js`.
- Mỗi chunk log có các trường:
  - `totalGzipInChunk`: tổng số gzip trong chunk.
  - `ids`: danh sách ID chính của gzip đã tải.
  - `items`: chi tiết từng gzip gồm `id`, `fileName`, `filePath`, `bytes`, `source`.
  - `lines`: dạng đọc nhanh, ví dụ `Tong so gzip trong chunk do: 25`, `ID:... file:...gz`.
- Áp dụng log chunk gzip cho:
  - Luồng 2 `scan:gzip:bulk`: log page gzip từ smart-search.
  - Luồng 3 `scan:gzip:details`: log detail gzip theo từng nhóm API.
  - Luồng 4 `scan:gzip:hoso`: log smart-search contract, list contract PO và detail contract PO.
- Chỉ ghi log cho gzip tải mới. File bị skip vì đã tồn tại sẽ không tính vào chunk tải mới.
- Cập nhật README phần log để mô tả dòng `gzip download chunk`.
- Thêm test cho helper log chunk gzip.

## File đã thay đổi

- `src/logging/jobLogFile.js`
- `src/scan/fetchBulkGzip.js`
- `src/scan/fetchDetailGzip.js`
- `src/scan/fetchHoSoGzip.js`
- `test/jobLogFile.test.js`
- `README.md`

## Kiểm tra

- Đã chạy kiểm tra cú pháp:
  - `node --check src/logging/jobLogFile.js`
  - `node --check src/scan/fetchBulkGzip.js`
  - `node --check src/scan/fetchDetailGzip.js`
  - `node --check src/scan/fetchHoSoGzip.js`
- Đã chạy `npm test`.
- Kết quả: 44 test pass, 0 fail.

## Quyết định kỹ thuật

- Chọn tạo helper logging dùng chung thay vì viết log riêng trong từng luồng.
- Lý do: giữ trách nhiệm định dạng log ở `src/logging`, còn các luồng tải chỉ gửi thông tin gzip đã tải.
- Trade-off: log chỉ flush theo chunk hoặc khi job/group kết thúc, nên một vài gzip cuối chunk sẽ xuất hiện ở cuối nhóm thay vì ngay từng request.
- Rủi ro còn lại: nếu process bị kill cứng trước khi flush chunk cuối, vài dòng log cuối có thể chưa kịp ghi. Các lỗi bình thường trong code path đã có flush khi catch.
