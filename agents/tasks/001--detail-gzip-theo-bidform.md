# Báo cáo tác vụ: lấy detail gzip theo bidForm

## Thay đổi

- Thêm mapping `bidForm` sang 3 nhóm API detail:
  - `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN` dùng endpoint `lcnt_tbmt_ttc_ldt`.
  - `KHAC` dùng endpoint `lcnt_tbmt_ttc_vk_adb`.
  - `CGTTRG` dùng endpoint `online-reoffer/detail`.
- Thêm lệnh `npm run scan:gzip:details` để đọc 3 file nhóm API trong `src/data/json/by-bidform/`, gọi detail API theo từng record, và lưu gzip vào `src/data/json/detail/gzip/<nhóm-api>/`.
- Thêm cấu hình endpoint và danh sách bidForm được bật trong `src/config/appConfig.js` và `.env.example`.
- Tách logic detail gzip sang `src/scan/fetchDetailGzip.js` để dễ đọc, giữ `src/scan/fetchBulkGzip.js` cho bulk/search.
- Tách helper dùng chung sang `src/scan/gzipSupport.js` để không lặp logic token, HTTP gzip, retry và ghi file.
- Chỉnh output sau `filtered.json` thành 3 file nhóm API: `ttc-ldt.json`, `ttc-vk-adb.json`, `detail.json`.
- Chỉnh detail input dùng trực tiếp 3 file nhóm API trong `by-bidform` thay vì đọc lại toàn bộ `filtered.json`.
- Chỉnh luồng detail chạy song song theo nhóm API: nhiều nhóm có thể chạy cùng lúc, và mỗi nhóm có concurrency riêng qua `DETAIL_CONCURRENCY_PER_GROUP`.
- Thêm log runtime cho detail job tại `src/data/log/detail-gzip-<timestamp>.log`, gồm tốc độ chuẩn theo job/group và failure details.
- Thêm log runtime cho bulk job tại `src/data/log/bulk-gzip-<timestamp>.log`, gồm duration, pages/second và records/second.
- Thêm `DETAIL_MAX_ATTEMPTS` để record lỗi sau số lần retry tối đa được ghi log và job tiếp tục chạy.
- Thêm cooldown/backoff theo group qua `DETAIL_COOLDOWN_MS` và `DETAIL_COOLDOWN_EVERY_FAILURES` khi gặp HTML block, timeout hoặc reset kết nối liên tiếp.
- Cập nhật README với lệnh mới và mapping endpoint.
- Thêm kiểm thử cho mapping endpoint, token URL và payload detail.

## Tệp đã thay đổi

- `src/config/appConfig.js`
- `src/scan/fetchBulkGzip.js`
- `src/scan/detailApiGroups.js`
- `src/scan/fetchDetailGzip.js`
- `src/scan/gzipSupport.js`
- `test/mergeIncrementalRecords.test.js`
- `package.json`
- `.env.example`
- `README.md`

## Kiểm chứng

- Đã chạy `npm test`.
- Kết quả mới nhất: 7 kiểm thử pass, 0 fail.
- Đã xoá các file JSON nhóm cũ trong `src/data/json/by-bidform/` và chạy lại bulk bằng `node src/scan/fetchBulkGzip.js` với `FORCE_REFRESH=false`.
- Kết quả output nhóm mới: `ttc-ldt.json` có 8058 dòng, `detail.json` có 1936 dòng, `ttc-vk-adb.json` có 6 dòng.
- Đã chạy thử luồng detail với `DETAIL_ENABLED_BID_FORMS=KHAC`; kết quả fetch 6/6 và ghi 6 file `.gz` vào `src/data/json/detail/gzip/ttc-vk-adb/`.
- Đã chạy hoàn tất nhóm `CGTTRG`; kết quả ghi 1936 file `.gz` vào `src/data/json/detail/gzip/detail/`.
- Đã chạy hoàn tất nhóm `CGTT,CHCT,DTHC,DTRR,TVCN`; kết quả ghi 8058 file `.gz` vào `src/data/json/detail/gzip/ttc-ldt/`.
- Khi chạy nhóm lớn, endpoint có lúc trả HTML/timeout; đã thêm `DETAIL_REQUEST_DELAY_MS` và retry timeout để resume ổn định hơn. Lần hoàn tất dùng `CONCURRENCY=1`, `REQUEST_TIMEOUT_MS=60000`, `DETAIL_REQUEST_DELAY_MS=800`.
- Đã chạy thử luồng detail song song theo 3 nhóm với `DETAIL_GROUP_PARALLELISM=3`, `DETAIL_CONCURRENCY_PER_GROUP=2`; vì đủ 10000 file gzip từ trước nên kết quả skip toàn bộ file hợp lệ.

## Rủi ro còn lại

- Payload detail hiện gửi các trường đã có trong `filtered.json`: `id`, `notifyId`, `notifyNo`, `bidForm`. Nếu API nguồn yêu cầu thêm trường khác ngoài snapshot hiện có, cần mở rộng payload từ dữ liệu raw search hoặc detail contract thực tế.
