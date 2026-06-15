# Báo cáo task 099 - Kiểm tra bảng DB không còn dùng
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Kiểm tra database hiện tại có bảng nào không còn nằm trong luồng chạy hệ thống.
- Đặc biệt kiểm tra các bảng raw/staging cũ như `ImportRun`, `ThongTinThauDetailRaw`, `ThongTinThauDetailRawStaging`.
- Chưa drop bảng vì thao tác drop là phá hủy dữ liệu và cần xác nhận riêng.

## Cách kiểm tra

- Đọc script hiện tại trong `package.json`.
- Đọc schema và import hiện tại trong `src/db`.
- Tìm tham chiếu bảng raw/staging cũ trong code, bỏ qua `src/data/**`.
- Kết nối read-only tới SQL Server bằng cấu hình `.env`:
  - Database: `WareHouseV2`
  - Schema: `dbo`
- Liệt kê bảng thật đang tồn tại và đếm số dòng từng bảng.

## Kết quả từ code

Các script DB hiện còn chạy:

- `db:setup`
- `db:preview:procurement`
- `db:preview:contract-po`
- `db:import:procurement-preview`
- `db:import:contract-po`

Các bảng nghiệp vụ hiện được schema và mapper/import sử dụng:

- `BenMoiThau`
- `ChuDauTu`
- `DiaDiem`
- `HoSoMoiThau`
- `KetQuaChaoGiaTrucTuyen`
- `KetQuaLuaChonNhaThau`
- `LoThau`
- `NhaThau`
- `ThongBaoMoiThau`
- `ThongTinChaoGia`
- `ThongTinChiTietHopDong`
- `ThongTinChuYeuHopDong`
- `ThongTinChung`
- `ThongTinChungKHLCNT`
- `ThongTinCoBan`
- `ThongTinDuThau`
- `ThongTinGoiThau`
- `ThongTinHangHoa`
- `ThongTinQuyetDinhPheDuyet`

Các bảng raw/staging cũ không còn được code hiện tại gọi:

- `ImportRun`
- `ThongTinThauDetailRaw`
- `ThongTinThauDetailRawStaging`

## Kết quả từ database WareHouseV2

Database hiện có đủ 19 bảng nghiệp vụ đang được schema hiện tại khai báo.

Số dòng hiện tại:

- `BenMoiThau`: 0
- `ChuDauTu`: 418
- `DiaDiem`: 0
- `HoSoMoiThau`: 0
- `KetQuaChaoGiaTrucTuyen`: 0
- `KetQuaLuaChonNhaThau`: 0
- `LoThau`: 0
- `NhaThau`: 913
- `ThongBaoMoiThau`: 0
- `ThongTinChaoGia`: 0
- `ThongTinChiTietHopDong`: 6201
- `ThongTinChung`: 0
- `ThongTinChungKHLCNT`: 0
- `ThongTinChuYeuHopDong`: 6201
- `ThongTinCoBan`: 0
- `ThongTinDuThau`: 0
- `ThongTinGoiThau`: 487
- `ThongTinHangHoa`: 0
- `ThongTinQuyetDinhPheDuyet`: 0

Database còn có thêm:

- `sysdiagrams`: 0 dòng, không thuộc pipeline. Đây là bảng phụ do SQL Server/SSMS tạo cho Database Diagram.

## Kết luận

- Không còn bảng raw SQL cũ trong `WareHouseV2.dbo`, nên hiện tại không có `ImportRun`, `ThongTinThauDetailRaw`, `ThongTinThauDetailRawStaging` để drop trong database này.
- Bảng raw hiện tại của hệ thống là raw JSON trên disk trong `src/data/json/**/raw`, không phải raw table trong SQL Server.
- Các bảng nghiệp vụ dù đang 0 dòng vẫn nên giữ, vì mapper/import hiện tại vẫn có thể ghi vào các bảng đó khi dữ liệu tương ứng xuất hiện.
- `sysdiagrams` không cần cho pipeline. Có thể drop nếu muốn DB chỉ còn bảng nghiệp vụ, nhưng cũng có thể giữ vì nó không ảnh hưởng luồng import.

## Đề xuất

- Không drop 19 bảng nghiệp vụ hiện tại.
- Không cần xử lý các bảng raw SQL cũ vì chúng không tồn tại trong DB hiện tại.
- Nếu muốn dọn sạch tuyệt đối, chỉ cân nhắc drop `sysdiagrams` sau khi xác nhận không dùng Database Diagram trong SSMS.

## Kiểm tra

- Đã kiểm tra code bằng `rg` trên `src/db`, `test`, `package.json`, `README.md`, loại trừ `src/data/**`.
- Đã kết nối read-only và query metadata/row count trong SQL Server.
- Không thay đổi code nên không cần chạy lại test.
