# Reset và import lại preview với giá trị "Không có dữ liệu"
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Drop/recreate toàn bộ bảng nghiệp vụ trong database `WareHouseV2` để schema mới được áp dụng đầy đủ.
- Import lại nhóm preview `ttc-vk-adb` từ `src/data/json/procurement-mapped/ttc-vk-adb.json`.
- Đảm bảo cột chữ lưu được đúng Unicode `"Không có dữ liệu"`.
- Đảm bảo cột số/ngày/bit/id không bị ép chữ vào SQL Server, mà giữ `NULL` để đúng kiểu dữ liệu.

## Thay đổi đã thực hiện

- Cập nhật `src/db/importProcurementPreviewGroup.js`:
  - Cột text giữ marker `"Không có dữ liệu"`.
  - Cột số/ngày/bit/id chuyển marker và chuỗi rỗng về SQL `NULL`.
  - Giữ tương thích marker cũ `"Không có"` bằng cách chuẩn hóa thành `"Không có dữ liệu"` cho cột text.

- Cập nhật `src/db/procurementSchema.js`:
  - Chuyển các cột mã nghiệp vụ có thể nhận marker sang `NVARCHAR(50)`:
    - `MaTBMT`
    - `MaKLCNT`
    - `MaGoiThau`
    - `MaPhan`
    - `MaChuDauTu`
    - `MaBenMoiThau`
    - `MaDinhDanh`
  - Giữ nguyên các khóa kỹ thuật/khóa nối như `goi_thau_id`, `tbmt_id` dạng `VARCHAR(50)` vì các cột này dùng làm quan hệ, không dùng để hiển thị marker tiếng Việt.

- Cập nhật test:
  - `test/importProcurementPreviewGroup.test.js`
  - `test/procurementSchema.test.js`

- Cập nhật `README.md`:
  - Ghi rõ quy ước insert SQL Server:
    - Cột chữ giữ `""` hoặc `"Không có dữ liệu"`.
    - Cột số/ngày/bit/id chuyển thành SQL `NULL`.

## Lệnh đã chạy

- `npm test`
- `node --check src/db/importProcurementPreviewGroup.js`
- `node --check src/db/procurementPreviewMapper.js`
- `node --check src/db/procurementSchema.js`
- `npm run db:preview:procurement`
- `npm run db:reset:procurement-schema`
- `npm run db:import:procurement-preview`

## Log runtime

- Preview mới nhất:
  - `src/data/log/db-preview-procurement-2026-06-03T15-57-45-416Z.log`
- Reset schema cuối cùng:
  - `src/data/log/db-reset-procurement-schema-2026-06-03T16-52-42-776Z.log`
- Import preview cuối cùng:
  - `src/data/log/db-import-procurement-preview-2026-06-03T16-55-09-921Z.log`

## Kết quả kiểm tra

- `npm test`: pass `23/23`.
- Reset schema cuối cùng:
  - Database: `WareHouseV2`
  - Schema: `dbo`
  - Thời gian: `1.177s`
- Import preview cuối cùng:
  - Group: `ttc-vk-adb`
  - Thời gian: `0.615s`

Số dòng sau import:

- `ChuDauTu`: `1`
- `BenMoiThau`: `1`
- `NhaThau`: `6`
- `ThongTinGoiThau`: `6`
- `ThongBaoMoiThau`: `6`
- `ThongTinChung`: `6`
- `LoThau`: `7`
- `DiaDiem`: `6`
- `HoSoMoiThau`: `6`
- `ThongTinCoBan`: `6`
- `ThongTinChungKHLCNT`: `6`
- `ThongTinDuThau`: `6`
- `ThongTinQuyetDinhPheDuyet`: `6`
- `KetQuaLuaChonNhaThau`: `6`
- `KetQuaChaoGiaTrucTuyen`: `6`
- `ThongTinChaoGia`: `7`
- `ThongTinHangHoa`: `6`
- `ThongTinChuYeuHopDong`: `6`

Mẫu kiểm tra trực tiếp trong SQL Server:

- `NhaThau.MaDinhDanh`: `"Không có dữ liệu"`
- `NhaThau.TenNhaThau`: `"Không có dữ liệu"`
- `ThongTinHangHoa.TenHangHoa`: `"Không có dữ liệu"`
- `ThongTinHangHoa.KhoiLuong`: `NULL`
- `KetQuaChaoGiaTrucTuyen.GiaDuThau`: `NULL`
- `ThongTinChuYeuHopDong.loai_hop_dong`: `"Không có dữ liệu"`

Kiểu cột mã nghiệp vụ đã kiểm tra là `nvarchar`:

- `MaBenMoiThau`
- `MaChuDauTu`
- `MaPhan`
- `MaDinhDanh`
- `MaKLCNT`
- `MaTBMT`
- `MaGoiThau`

## Quyết định kiến trúc

- Lựa chọn: giữ marker `"Không có dữ liệu"` trong JSON preview và cột SQL dạng chữ; không lưu marker vào cột số/ngày/bit/id.
- Lý do: người vận hành vẫn xem được bảng thiếu dữ liệu theo đúng yêu cầu, nhưng SQL Server không bị sai kiểu dữ liệu ở các cột định lượng/thời gian.
- Đánh đổi: một số cột typed sẽ hiện `NULL` trong DB thay vì chữ `"Không có dữ liệu"`. Phần hiển thị sau này nếu cần có thể render `NULL` thành `"Không có dữ liệu"` ở tầng UI/report.
- Rủi ro còn lại: hiện mới import thử nhóm nhỏ `ttc-vk-adb`; khi import đủ `ttc-ldt` và `detail`, cần chạy thêm kiểm tra mapping theo từng nhóm để bắt field mới hoặc alias mới.

