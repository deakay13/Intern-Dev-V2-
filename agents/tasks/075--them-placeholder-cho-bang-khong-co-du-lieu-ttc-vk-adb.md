# Thêm placeholder cho bảng không có dữ liệu ttc-vk-adb
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Trong `src/data/json/procurement-mapped/ttc-vk-adb.json`, các bảng không có dữ liệu nguồn vẫn có dòng để nhìn được quan hệ khóa.
- Các cột nghiệp vụ của dòng placeholder ghi `"Không có"`.

## Thay đổi

- Cập nhật `src/db/procurementPreviewMapper.js`:
  - Nếu không có nhà thầu trong response, tạo dòng `NhaThau` placeholder và nối `ThongTinGoiThau.nha_thau_id`.
  - Nếu không có kết quả chào giá trực tuyến, tạo dòng `KetQuaChaoGiaTrucTuyen` placeholder theo `goi_thau_id`.
  - Nếu không có hàng hóa, tạo dòng `ThongTinHangHoa` placeholder theo `tt_chung_id`.
  - Tạo dòng `ThongTinChuYeuHopDong` placeholder theo `goi_thau_id`.
- Cập nhật `test/procurementPreviewMapper.test.js` để kiểm tra placeholder.
- Cập nhật `README.md` với quy ước placeholder.

## Kết quả preview mới

- `NhaThau`: 6 dòng placeholder.
- `KetQuaChaoGiaTrucTuyen`: 6 dòng placeholder.
- `ThongTinHangHoa`: 6 dòng placeholder.
- `ThongTinChuYeuHopDong`: 6 dòng placeholder.

## Kiểm tra

- Đã chạy `npm test`: 23 test pass.
- Đã chạy `node --check src/db/procurementPreviewMapper.js`.
- Đã chạy `node --check src/db/importProcurementPreviewGroup.js`.
- Đã chạy `npm run db:preview:procurement`.
- Đã kiểm tra mẫu trong `ttc-vk-adb.json`:
  - `ThongTinGoiThau.nha_thau_id` nối tới `NhaThau.nha_thau_id`.
  - `KetQuaChaoGiaTrucTuyen.goi_thau_id` nối tới gói thầu.
  - `ThongTinHangHoa.tt_chung_id` nối tới thông tin chung.
  - `ThongTinChuYeuHopDong.goi_thau_id` nối tới gói thầu.

## Ghi chú

- Đây là placeholder để xem preview/mapping đầy đủ.
- Khi import preview vào SQL Server, `"Không có"` vẫn được chuẩn hóa về SQL `NULL` cho các cột nghiệp vụ.
