# Báo cáo task 038 - Cập nhật README pipeline queue và xóa runtime data

## Mục tiêu

- Cập nhật README với sơ đồ luồng mới sau khi áp dụng pipeline queue cho detail.
- Xóa toàn bộ file gzip và JSON runtime trong `src/data/json` để chạy lại luồng mới từ đầu.

## Thay đổi đã thực hiện

- Cập nhật `README.md`:
  - Thêm sơ đồ pipeline queue trong từng group detail.
  - Ghi rõ request worker tải/parse xong sẽ enqueue raw gzip và JSON rồi nhả slot để tải record tiếp theo.
  - Ghi rõ cuối group mới chờ gzip write queue và extract write queue hoàn tất.

- Dọn runtime data:
  - Đã xóa toàn bộ file `*.json` và `*.gz` dưới `src/data/json`.
  - Kiểm tra lại không còn file runtime trong `src/data/json`.

## Kiểm chứng

- Đã chạy:

```powershell
npm test
```

- Kết quả:
  - 7 test pass.
  - 0 test fail.

## Lưu ý vận hành

- Vì đã xóa `runtime-token.json`, lần chạy mới phải bắt đầu từ:

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
```
