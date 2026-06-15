# Cập nhật bảng KetQuaLuaChonNhaThau

## Mục tiêu

- Rút gọn bảng `KetQuaLuaChonNhaThau`, chỉ giữ khóa chính, khóa ngoại và các cột nghiệp vụ được yêu cầu.
- Chuyển các mapping kết quả lựa chọn nhà thầu ra khỏi bảng cũ không phù hợp.
- Reset lại schema nghiệp vụ trong database `WareHouseV2`.

## Thay đổi

- Cập nhật `src/db/procurementSchema.js`:
  - `KetQuaLuaChonNhaThau` còn các cột: `kq_id`, `goi_thau_id`, `NgayPD`, `TrangThaiPD`, `DonGiaTrungThau`, `ThanhTien`.
  - Giữ `PK_KetQuaLuaChonNhaThau`, `UQ_KetQuaLuaChonNhaThau_goi_thau_id` và `FK_KetQuaLuaChonNhaThau_ThongTinGoiThau`.
  - Xóa `DonGiaTrungThau` khỏi `ThongTinHangHoa`.
  - Xóa `NgayPD`, `TrangThaiPD` khỏi `ThongTinQuyetDinhPheDuyet`.
- Cập nhật `src/db/procurementFieldMapping.js`:
  - `decisionDate -> NgayPD`.
  - `approvalStatus -> TrangThaiPD`.
  - `unitPrice -> DonGiaTrungThau`.
  - `totalPrice -> ThanhTien`.
- Cập nhật test schema và test mapping để bắt đúng các cột đã chuyển.
- Cập nhật `README.md` để tài liệu mapping khớp schema hiện tại.

## Quyết định kiến trúc

- Chọn gom các field kết quả phê duyệt và giá trúng thầu cấp kết quả vào `KetQuaLuaChonNhaThau`.
- Lý do: `NgayPD`, `TrangThaiPD`, `DonGiaTrungThau`, `ThanhTien` mô tả kết quả lựa chọn nhà thầu, không phải thuộc tính hàng hóa thuần túy hoặc file quyết định phê duyệt.
- Đánh đổi: ở bước import nghiệp vụ sau này cần mapper rõ ràng để lấy dữ liệu từ nhiều nhánh JSON và đổ về cùng một bảng kết quả.
- Rủi ro còn lại: hiện mới cập nhật schema và mapping khai báo; chưa import dữ liệu nghiệp vụ vào các bảng này.

## Kiểm tra

- Đã chạy `npm test`: 18 test pass.
- Đã chạy `npm run db:reset:procurement-schema`.
- Log reset DB: `src/data/log/db-reset-procurement-schema-2026-06-03T08-14-25-991Z.log`.
- Metadata SQL Server sau reset:
  - `KetQuaLuaChonNhaThau`: `kq_id`, `goi_thau_id`, `NgayPD`, `TrangThaiPD`, `DonGiaTrungThau`, `ThanhTien`.
  - `ThongTinHangHoa`: không còn `DonGiaTrungThau`.
  - `ThongTinQuyetDinhPheDuyet`: không còn `NgayPD`, `TrangThaiPD`.
  - `FK_KetQuaLuaChonNhaThau_ThongTinGoiThau` vẫn nối `KetQuaLuaChonNhaThau.goi_thau_id` sang `ThongTinGoiThau.goi_thau_id`.
