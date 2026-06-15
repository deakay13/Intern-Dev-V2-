# Insert thử nhóm preview ttc-vk-adb
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Insert thử một nhóm dữ liệu đã map từ JSON preview vào các bảng nghiệp vụ trong database `WareHouseV2`.
- Chọn nhóm nhỏ nhất `ttc-vk-adb` để giảm rủi ro và dễ kiểm tra.
- Không thay đổi luồng import raw detail hiện có.

## Thay đổi

- Thêm script `npm run db:import:procurement-preview` trong `package.json`.
- Thêm `src/db/importProcurementPreviewGroup.js`:
  - Đọc `src/data/json/procurement-mapped/<group>.json`.
  - Mặc định import nhóm `ttc-vk-adb`.
  - Kiểm tra các bảng nghiệp vụ đang rỗng trước khi insert.
  - Insert trong transaction.
  - Insert bảng cha trước bảng con.
  - Không insert identity thủ công; để SQL Server tự sinh identity rồi remap FK nội bộ.
  - Chuẩn hóa ngày dạng `+0000`, số, bit và text trước khi bind parameter.
- Thêm test `test/importProcurementPreviewGroup.test.js`.
- Cập nhật `README.md` với lệnh import thử.

## Lỗi gặp và cách xử lý

- Lần đầu lỗi alias SQL `rowCount`; đã đổi thành `[row_count]`.
- Lần tiếp theo lỗi `IDENTITY_INSERT`; đã đổi thiết kế sang để DB tự sinh identity và remap FK.
- Lần tiếp theo lỗi `Invalid string` do cột text nhận số; đã chuẩn hóa text về `String(value)`.
- Các lần lỗi đều rollback transaction, không để lại dữ liệu nửa chừng.

## Kết quả insert thử

- Lệnh đã chạy thành công:

```powershell
npm run db:import:procurement-preview
```

- Group: `ttc-vk-adb`.
- Database: `WareHouseV2`.
- Log: `src/data/log/db-import-procurement-preview-2026-06-03T09-11-15-258Z.log`.
- Thời gian: 0,657 giây.

Số dòng đã insert:

- `ChuDauTu`: 1.
- `BenMoiThau`: 1.
- `NhaThau`: 0.
- `ThongTinGoiThau`: 6.
- `ThongBaoMoiThau`: 6.
- `ThongTinChung`: 6.
- `ThongTinCoBan`: 6.
- `ThongTinChungKHLCNT`: 6.
- `ThongTinDuThau`: 6.
- `ThongTinQuyetDinhPheDuyet`: 6.
- `KetQuaLuaChonNhaThau`: 6.
- `KetQuaChaoGiaTrucTuyen`: 0.
- `LoThau`: 7.
- `ThongTinChaoGia`: 7.
- `DiaDiem`: 6.
- `HoSoMoiThau`: 6.
- `ThongTinHangHoa`: 0.
- `ThongTinChuYeuHopDong`: 0.

## Kiểm tra

- Đã chạy `npm test`: 21 test pass.
- Đã chạy `node --check src/db/importProcurementPreviewGroup.js`.
- Đã query count các bảng nghiệp vụ sau insert.
- Đã query join mẫu từ `ThongTinGoiThau` sang `ThongBaoMoiThau`, `ThongTinChung`, `ThongTinCoBan`, `ThongTinDuThau`, `KetQuaLuaChonNhaThau`, `ChuDauTu`, `BenMoiThau`; dữ liệu nối được.

## Rủi ro còn lại

- Đây mới là import thử từ preview, chưa phải import nghiệp vụ idempotent chính thức.
- Guard hiện yêu cầu bảng nghiệp vụ rỗng để tránh trùng dữ liệu khi chạy lại.
- Identity trong SQL Server có thể bị nhảy số sau các lần transaction lỗi; điều này không ảnh hưởng quan hệ FK vì FK được remap theo identity mới.
- Muốn import nhiều group hoặc chạy lặp lại cần thiết kế staging + MERGE riêng cho từng bảng nghiệp vụ.
