# Báo cáo task 037 - Pipeline queue cho luồng tải detail

## Mục tiêu

- Tăng tốc luồng `scan:gzip:details` bằng cách không để request worker phải chờ ghi file xong.
- Tách tải/parse detail khỏi bước ghi `.gz` và append JSON extracted.

## Thay đổi đã thực hiện

- Cập nhật `src/scan/fetchDetailGzip.js`:
  - Thêm `createAsyncWriteQueue` để xếp hàng thao tác ghi bất đồng bộ theo group.
  - `fetchDetailGzipOnce` chỉ còn tải response, giải nén/parse JSON, tạo gzip buffer và trả kết quả.
  - Ghi raw `.gz` được đẩy vào gzip write queue thay vì `await writeFileAtomic` ngay trong request worker.
  - Append JSON vào file group được đẩy vào extract write queue thay vì `await extractWriter.append`.
  - Request worker sau khi tải/parse xong có thể nhả slot để tải record tiếp theo.
  - Cuối mỗi group mới `await gzipWriter.wait()` và `extractWriter.commit()`.
  - Nếu write queue lỗi hoặc group có record failed, `.json.tmp` sẽ bị rollback để tránh output thiếu dữ liệu.

- Cập nhật `README.md`:
  - Ghi rõ detail dùng pipeline queue nội bộ.
  - Cập nhật sơ đồ luồng detail: tải/parse -> gzip write queue + extract write queue.

## Luồng detail sau thay đổi

```text
Request worker
-> tải gzip detail
-> giải nén/parse JSON
-> enqueue ghi .gz
-> enqueue append JSON
-> nhả slot để tải record tiếp theo

Group writer queues
-> ghi .gz theo queue
-> append JSON theo queue
-> cuối group chờ queue hoàn tất
-> rename .json.tmp thành .json nếu không lỗi
```

## Kiểm chứng

- Đã chạy:

```powershell
node --check src/scan/fetchDetailGzip.js
npm test
```

- Kết quả:
  - 7 test pass.
  - 0 test fail.

## Rủi ro còn lại

- Chưa chạy benchmark live sau thay đổi này, nên chưa có số liệu tốc độ thực tế mới.
- Queue ghi file giữ buffer trong bộ nhớ đến khi ghi xong; với 10.000 record hiện vẫn là mức chấp nhận được, nhưng nếu tăng quy mô lớn hơn nhiều thì nên thêm giới hạn backpressure cho queue.
- Thứ tự JSON trong file group vẫn theo thứ tự request hoàn tất, không cam kết đúng thứ tự input tuyệt đối khi concurrency lớn hơn 1.
