# Kiểm tra field null/không có với smart-search

## Mục tiêu

Tạo file Markdown kiểm tra toàn bộ field nghiệp vụ đang mapping, xác định field nào trong detail response bị `null`, rỗng hoặc không có, rồi đối chiếu xem smart-search gốc có field/value tương ứng hay không.

## Thay đổi đã thực hiện

- Tạo file `KIEM_TRA_FIELD_NULL_KHONG_CO_SMART_SEARCH.md`.
- Phân tích 3 nhóm detail:
  - `ttc-ldt`
  - `ttc-vk-adb`
  - `detail`
- Đối chiếu với 200 file gzip smart-search gốc trong `src/data/json/gzip`.
- Kiểm tra toàn bộ field có trong `src/db/procurementFieldMapping.js`.
- Ghi rõ:
  - field có value trong detail;
  - field có trong detail nhưng `null`;
  - field có trong detail nhưng rỗng;
  - field không có trong detail;
  - smart-search gốc có thể bổ sung được field nào;
  - field nào không có value ở cả detail và smart-search.

## Kết quả chính

- Smart-search gốc có 10000 record từ 200 file gzip.
- Tổng field nghiệp vụ có mapping: 75.
- Có 23/75 field mà detail thiếu/null/rỗng nhưng smart-search gốc có value.
- Có 4/75 field không có value ở cả detail và smart-search gốc:
  - `DiaDiem.TenPhuongXa`
  - `HoSoMoiThau.Phan2YeuCauKyThuat`
  - `KetQuaLuaChonNhaThau.ThanhTien`
  - `ThongTinGoiThau.DonViGiaDuToanGT`

## Kiểm chứng

- Đã chạy script Node đọc:
  - `src/data/json/detail/extracted/*.json`
  - `src/data/json/by-bidform/*.json`
  - `src/data/json/gzip/*.gz`
  - `src/db/procurementFieldMapping.js`
- Không thay đổi code chạy pipeline.
- Không cần chạy `npm test` vì task chỉ tạo báo cáo Markdown, không đổi behavior.

## Rủi ro còn lại

- Báo cáo dựa trên dữ liệu runtime hiện có trong `src/data/json/**`. Nếu crawl lại ngày khác, số lượng field có thể thay đổi.
- `by-bidform/*.json` hiện chỉ giữ metadata rút gọn, nên các field smart-search có thể bổ sung chưa tự động được mapper dùng nếu chưa mở rộng luồng 2.
