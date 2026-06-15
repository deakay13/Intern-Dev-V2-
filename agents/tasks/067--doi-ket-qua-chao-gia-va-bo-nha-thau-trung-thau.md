# Đổi bảng kết quả chào giá và bỏ bảng nhà thầu trúng thầu

## Mục tiêu

- Loại bỏ bảng `ThongTinNhaThauTrungThau`.
- Đổi `KetQuaChaoGiaTrucTiep` thành `KetQuaChaoGiaTrucTuyen`.
- Rút gọn bảng chào giá trực tuyến chỉ giữ khóa chính/khóa ngoại và các cột mapping mới.
- Nối `NhaThau` vào `ThongTinGoiThau`.

## Thay đổi schema

- Bỏ khỏi schema tạo mới:
  - `ThongTinNhaThauTrungThau`
  - `KetQuaChaoGiaTrucTiep`
- Giữ hai bảng cũ trong danh sách drop để reset DB dọn sạch nếu còn tồn tại.
- Thêm bảng `KetQuaChaoGiaTrucTuyen`:
  - `kq_chao_gia_id`
  - `goi_thau_id`
  - `GiaDuThau`
  - `GiaDuThauCuoiCung`
  - `ThoiGianChaoGiaCuoiCung`
  - `SoLanChaoGia`
- Thêm `ThongTinGoiThau.nha_thau_id`.
- Thêm FK:
  - `KetQuaChaoGiaTrucTuyen.goi_thau_id -> ThongTinGoiThau.goi_thau_id`
  - `ThongTinGoiThau.nha_thau_id -> NhaThau.nha_thau_id`
- Xóa FK cũ:
  - `FK_KetQuaChaoGiaTrucTiep_ThongTinGoiThau`
  - `FK_ThongTinNhaThauTrungThau_KetQuaLuaChonNhaThau`

## Mapping đã cập nhật

- `KetQuaChaoGiaTrucTuyen`:
  - `reofferPrice/bidPrice -> GiaDuThau`
  - `reofferPriceFinal/bidFinalPrice/winningPrice -> GiaDuThauCuoiCung`
  - `reofferDate -> ThoiGianChaoGiaCuoiCung`
  - `times/reofferTimes -> SoLanChaoGia`

## File đã thay đổi

- `src/db/procurementSchema.js`
- `src/db/procurementFieldMapping.js`
- `test/procurementSchema.test.js`
- `test/procurementFieldMapping.test.js`
- `README.md`

## Xác minh

- Đã chạy `npm test`.
- Kết quả: 18/18 test pass.
- Đã chạy `npm run db:reset:procurement-schema`.
- Database: `WareHouseV2`.
- Log reset: `src/data/log/db-reset-procurement-schema-2026-06-03T07-38-56-163Z.log`.
- Query metadata xác nhận:
  - DB hiện có 18 bảng nghiệp vụ.
  - `KetQuaChaoGiaTrucTuyen` có đúng 6 cột.
  - `ThongTinGoiThau` có `nha_thau_id`.
  - `KetQuaChaoGiaTrucTiep` không còn trong DB.
  - `ThongTinNhaThauTrungThau` không còn trong DB.
- Query FK xác nhận:
  - `FK_KetQuaChaoGiaTrucTuyen_ThongTinGoiThau`
  - `FK_ThongTinGoiThau_NhaThau`

## Quyết định kiến trúc

- Bảng mới `KetQuaChaoGiaTrucTuyen` giữ vai trò kết quả chào giá trực tuyến và nối thẳng về gói thầu.
- `NhaThau` nối vào `ThongTinGoiThau` theo yêu cầu hiện tại.
- Bảng trúng thầu cũ bị loại khỏi schema tạo mới nhưng vẫn được cleanup trong reset để không còn rác DB cũ.

## Rủi ro còn lại

- Nếu một gói thầu có nhiều nhà thầu, FK trực tiếp `ThongTinGoiThau.nha_thau_id` chỉ biểu diễn được một nhà thầu chính. Khi cần quan hệ nhiều nhà thầu trên một gói, nên dùng bảng liên kết riêng.
- Chưa có importer nghiệp vụ để ghi dữ liệu sạch vào các bảng này.
