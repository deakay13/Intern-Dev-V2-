# Kiểm tra ô trống trong database nghiệp vụ

## Mục tiêu

- Kiểm tra các ô trống trong các bảng nghiệp vụ sau khi import nhóm `detail`.
- Phân biệt các trạng thái dữ liệu:
  - `NULL`
  - chuỗi rỗng `''`
  - marker `"Không có dữ liệu"`
  - giá trị thật
- Giải thích vì sao bảng `NhaThau` có nhiều dòng `TenNhaThau` trống.

## Kết quả chính

Các ô trống như ảnh ở bảng `NhaThau` không phải lỗi insert và không phải mất dữ liệu trong SQL Server. Đó là chuỗi rỗng `''`.

Theo mapper hiện tại:

- Field không tồn tại trong response gốc -> `"Không có dữ liệu"`.
- Field có tồn tại nhưng API trả `null`, rỗng hoặc chuỗi trắng -> `""`.
- Cột số/ngày/bit/id không lưu chữ marker, mà chuyển giá trị thiếu thành SQL `NULL` để giữ đúng kiểu dữ liệu.

## Kiểm tra bảng NhaThau

Tổng dòng `NhaThau`: `10845`.

Phân loại cột `TenNhaThau`:

- `NULL`: `0`
- Chuỗi rỗng `''`: `8286`
- `"Không có dữ liệu"`: `0`
- Có giá trị thật: `2559`

Dải dòng trong ảnh:

- `nha_thau_id = 946`, `MaDinhDanh = vn0110053621`: có tên nhà thầu.
- `nha_thau_id = 947`, `MaDinhDanh = vn2601094951`: có tên nhà thầu.
- `nha_thau_id = 948`, `MaDinhDanh = PP2600201597`: `TenNhaThau = ''`.
- `nha_thau_id = 949`, `MaDinhDanh = PP2600201598`: `TenNhaThau = ''`.
- `nha_thau_id = 950`, `MaDinhDanh = PP2600201599`: `TenNhaThau = ''`.
- `nha_thau_id = 951`, `MaDinhDanh = PP2600201600`: `TenNhaThau = ''`.
- `nha_thau_id = 952`, `MaDinhDanh = PP2600201601`: `TenNhaThau = ''`.
- `nha_thau_id = 953`, `MaDinhDanh = vn0108586453`: có tên nhà thầu.

Kiểm tra ngược response gốc trong `src/data/json/detail/extracted/detail.json`:

- Các mã `PP2600201597` đến `PP2600201601` nằm trong `bidoListContractorReofferPassedDTOList`.
- Object gốc có field `contractorName`.
- Giá trị `contractorName` là `null`.

Vì vậy DB hiển thị ô trống là đúng theo quy ước: field có trong response nhưng API không trả giá trị tên nhà thầu.

## Các cột text có chuỗi rỗng hoặc marker đáng chú ý

- `ThongTinHangHoa.YeuCauKhac`
  - Tổng: `98544`
  - Chuỗi rỗng: `26286`
  - `"Không có dữ liệu"`: `17749`
  - Có giá trị: `54509`

- `LoThau.MaPhan`
  - Tổng: `35766`
  - Chuỗi rỗng: `26250`
  - Có giá trị: `9516`

- `LoThau.TenPhan`
  - Tổng: `35766`
  - Chuỗi rỗng: `26250`
  - Có giá trị: `9516`

- `ThongTinHangHoa.DiaDiemGiaoHang`
  - Tổng: `98544`
  - Chuỗi rỗng: `23184`
  - `"Không có dữ liệu"`: `17670`
  - Có giá trị: `57690`

- `NhaThau.TenNhaThau`
  - Tổng: `10845`
  - Chuỗi rỗng: `8286`
  - Có giá trị: `2559`

- `DiaDiem.TenPhuongXa`
  - Tổng: `2283`
  - Chuỗi rỗng: `2283`
  - Có giá trị: `0`

- `DiaDiem.TenQuanHuyen`
  - Tổng: `2283`
  - Chuỗi rỗng: `84`
  - Có giá trị: `2199`

- `ThongTinChungKHLCNT.TenDuAn`
  - Tổng: `1913`
  - Chuỗi rỗng: `11`
  - Có giá trị: `1902`

- `ThongTinHangHoa.ThoiGianGiaoHangSomNhat`
  - Tổng: `98544`
  - `"Không có dữ liệu"`: `40854`
  - Có giá trị: `57690`

- `HoSoMoiThau.Phan2YeuCauKyThuat`
  - Tổng: `1913`
  - `"Không có dữ liệu"`: `1913`

- `ThongTinChuYeuHopDong.loai_hop_dong`
  - Tổng: `1913`
  - `"Không có dữ liệu"`: `1913`

## Các cột typed có NULL đáng chú ý

- `ThongTinChaoGia.GiaDuToanPhanLo`
  - Tổng: `35766`
  - `NULL`: `35737`
  - Có giá trị: `29`

- `ThongTinChaoGia.BuocGiaVND`
  - Tổng: `35766`
  - `NULL`: `26250`
  - Có giá trị: `9516`

- `ThongTinChaoGia.GiaTranVND`
  - Tổng: `35766`
  - `NULL`: `18378`
  - Có giá trị: `17388`

- `KetQuaChaoGiaTrucTuyen.GiaDuThauCuoiCung`
  - Tổng: `29495`
  - `NULL`: `8286`
  - Có giá trị: `21209`

- `KetQuaLuaChonNhaThau.ThanhTien`
  - Tổng: `1913`
  - `NULL`: `1913`

- `ThongTinDuThau.ThoiDiemDongThau`
  - Tổng: `1913`
  - `NULL`: `1913`

- `ThongTinGoiThau.GiaDuToanGT`
  - Tổng: `1913`
  - `NULL`: `1913`

## Kết luận

- Các ô trống trong ảnh là chuỗi rỗng `''`, không phải lỗi hiển thị và không phải bị mất khi insert DB.
- Lý do trực tiếp: API có field nhưng trả `null` hoặc rỗng.
- Trường hợp field không tồn tại thì hệ thống đang hiển thị `"Không có dữ liệu"`.
- Trường hợp cột kiểu số/ngày/bit/id thì hệ thống dùng `NULL` thay vì chữ để không phá kiểu dữ liệu SQL.

## Rủi ro còn lại

- Nếu người dùng muốn nhìn đồng nhất hơn trong DB, có thể đổi quy ước import để cột text `null/rỗng` cũng lưu `"Không có dữ liệu"` thay vì `""`.
- Đổi quy ước này sẽ làm mất khả năng phân biệt giữa “field có nhưng API trả rỗng” và “field không tồn tại trong response gốc”.

