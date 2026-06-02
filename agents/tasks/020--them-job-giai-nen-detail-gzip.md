# Thêm job giải nén detail gzip

## Mục tiêu

- Thêm bước chạy sau khi 3 nhóm detail gzip đã tải xong.
- Job mới chỉ giải nén file `.gz`, không gọi lại endpoint.
- Ghi một file JSON gộp toàn bộ detail giống ý tưởng `filtered.json`.
- Đồng thời tách dữ liệu giải nén thành 3 file theo nhóm API detail.

## Thay đổi đã thực hiện

- Thêm file `src/scan/extractDetailGzip.js`:
  - Đọc input từ `src/data/json/by-bidform/*.json`.
  - Dựa theo 3 nhóm trong `detailApiGroups.js`.
  - Tìm file `.gz` tương ứng trong `src/data/json/detail/gzip/<group>`.
  - Giải nén gzip bằng helper `decodeResponse`.
  - Parse JSON để kiểm tra dữ liệu hợp lệ.
  - Ghi file gộp và file theo nhóm.
  - Ghi log vào `src/data/log/detail-extract-<timestamp>.log`.

- Cập nhật `src/config/appConfig.js`:
  - Thêm `OUTPUT_PATHS.detailExtractDir`.

- Cập nhật `src/scan/fetchDetailGzip.js`:
  - Export `detailFileName()` để job giải nén dùng cùng cách đặt tên file `.gz` với job tải detail.
  - Tránh tự viết lại logic đặt tên file.

- Cập nhật `package.json`:
  - Thêm script `scan:gzip:extract`.

- Cập nhật `README.md`:
  - Thêm lệnh `npm run scan:gzip:extract`.
  - Bổ sung mô tả output giải nén.

## Output mới

- File gộp toàn bộ detail đã giải nén:
  - `src/data/json/detail/extracted/filtered.json`.

- File theo nhóm:
  - `src/data/json/detail/extracted/by-group/ttc-ldt.json`.
  - `src/data/json/detail/extracted/by-group/ttc-vk-adb.json`.
  - `src/data/json/detail/extracted/by-group/detail.json`.

## Luồng chạy sau thay đổi

- Thứ tự đầy đủ:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
  - `pnpm run scan:gzip:details`.
  - `pnpm run scan:gzip:extract`.

## Kết quả chạy thử

- Đã chạy `pnpm run scan:gzip:extract`.
- Log: `src/data/log/detail-extract-2026-05-30T20-02-16-070Z.log`.
- Kết quả:
  - Tổng record giải nén: `10000`.
  - Tổng thời gian: `6.024 giây`.
  - Tốc độ: `1660.027 record/giây`.

- Theo nhóm:
  - `ttc-ldt`: `8087`.
  - `ttc-vk-adb`: `4`.
  - `detail`: `1909`.

## Verification

- Đã chạy `npm test`.
  - Kết quả: `7/7` test pass.
- Đã kiểm tra số record trong output JSON:
  - `src/data/json/detail/extracted/filtered.json`: `10000`.
  - `src/data/json/detail/extracted/by-group/ttc-ldt.json`: `8087`.
  - `src/data/json/detail/extracted/by-group/ttc-vk-adb.json`: `4`.
  - `src/data/json/detail/extracted/by-group/detail.json`: `1909`.

## Rủi ro còn lại

- File giải nén khá lớn:
  - File gộp khoảng `410MB`.
  - Nhóm `detail` khoảng `291MB`.
  - Nhóm `ttc-ldt` khoảng `119MB`.
- Job hiện ghi JSON dạng pretty print để dễ đọc, nên dung lượng lớn hơn dạng compact.
- Nếu cần tối ưu dung lượng/tốc độ ghi file sau này, có thể thêm chế độ compact JSON.
