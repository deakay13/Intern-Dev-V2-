# Báo cáo task 030 - Tích hợp giải nén ngay trong luồng tải detail gzip

## Mục tiêu

- Đổi luồng detail để vừa tải gzip vừa giải nén record đó.
- Vẫn lưu file `.gz` gốc theo từng nhóm để có thể kiểm tra hoặc rebuild lại.
- Ghi trực tiếp 3 file JSON detail theo nhóm trong cùng lệnh `npm run scan:gzip:details`.

## Thay đổi đã thực hiện

- Cập nhật `src/scan/fetchDetailGzip.js`:
  - Khi một request detail tải thành công, job parse JSON từ response đã giải nén và append ngay vào writer của group.
  - Khi record đã có gzip hợp lệ và bị skip tải lại, job đọc gzip hiện có, giải nén và append vào writer của group.
  - Mỗi group có một stream riêng:
    - `src/data/json/detail/extracted/ttc-ldt.json.tmp`
    - `src/data/json/detail/extracted/ttc-vk-adb.json.tmp`
    - `src/data/json/detail/extracted/detail.json.tmp`
  - Các request trong group vẫn chạy song song, nhưng thao tác ghi JSON được xếp hàng tuần tự để tránh ghi lẫn vào cùng file.
  - Nếu group không có lỗi, `.json.tmp` được rename thành `.json`.
  - Nếu group có record lỗi, `.json.tmp` bị xóa để tránh output thiếu dữ liệu nhưng nhìn như hoàn chỉnh.
  - Ghi thêm `src/data/json/detail/extracted/manifest.json` cho kết quả extract trong cùng detail job.

- Giữ `src/scan/extractDetailGzip.js`:
  - Lệnh `npm run scan:gzip:extract` vẫn là lệnh phụ để rebuild lại 3 file JSON từ gzip đã có, không gọi endpoint.

- Cập nhật `README.md`:
  - Mô tả lại rằng `npm run scan:gzip:details` vừa tải gzip vừa ghi JSON extracted.
  - Ghi rõ `npm run scan:gzip:extract` chỉ còn là lệnh phụ rebuild.

## Luồng mới

- `npm run auth:token`
  - Lấy token runtime.

- `npm run scan:gzip:bulk`
  - Tải bulk gzip.
  - Tạo `filtered.json`.
  - Tách 3 file input theo nhóm API detail trong `src/data/json/by-bidform/`.

- `npm run scan:gzip:details`
  - Đọc 3 file input.
  - Chạy 3 nhóm song song theo `DETAIL_GROUP_PARALLELISM`.
  - Trong mỗi nhóm, chạy nhiều request theo `DETAIL_CONCURRENCY_PER_GROUP`.
  - Mỗi record thành công:
    - Lưu gzip vào `src/data/json/detail/gzip/<group>/*.gz`.
    - Giải nén JSON ngay.
    - Append vào `src/data/json/detail/extracted/<group>.json.tmp`.
  - Khi group hoàn tất không lỗi, rename `.tmp` thành `.json`.

- `npm run scan:gzip:extract`
  - Chỉ dùng khi muốn rebuild JSON từ gzip đã tải, không nằm trong luồng chính bắt buộc nữa.

## Kiểm chứng

- Đã chạy:

```powershell
node --check src/scan/fetchDetailGzip.js
node --check src/scan/extractDetailGzip.js
npm test
```

- Kết quả:
  - 9 test pass.
  - 0 test fail.

## Rủi ro còn lại

- Chưa chạy live `npm run scan:gzip:details` sau thay đổi này vì sẽ gọi endpoint thật và có thể bị rate-limit nếu dữ liệu lớn.
- Thứ tự record trong file JSON group là thứ tự request hoàn tất, không cam kết đúng y nguyên thứ tự input khi concurrency lớn hơn 1. Nếu cần giữ thứ tự input tuyệt đối, phải đổi sang cơ chế buffer theo index rồi flush tuần tự, đổi lại sẽ tốn RAM hơn.
- Khi một group có lỗi sau retry tối đa, file JSON group đó không được publish để tránh dữ liệu thiếu. Gzip đã tải thành công trước lỗi vẫn được giữ lại trong thư mục gzip.
