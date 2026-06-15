# Cập nhật LoThau, hàng hóa, chủ đầu tư và bên mời thầu

## Mục tiêu

- Tiếp tục cập nhật schema theo mapping người dùng gửi.
- Xóa cột nghiệp vụ cũ trong các bảng được gửi, trừ khóa chính và khóa ngoại đang dùng để nối bảng.
- Thêm bảng mới:
  - `LoThau`
  - `ChuDauTu`
  - `BenMoiThau`
- Thêm liên kết:
  - `ThongTinChaoGia.lo_thau_id -> LoThau.lo_thau_id`
  - `ThongTinGoiThau.chu_dau_tu_id -> ChuDauTu.chu_dau_tu_id`
  - `ThongTinGoiThau.ben_moi_thau_id -> BenMoiThau.ben_moi_thau_id`

## Thay đổi schema

- `ThongTinChaoGia` hiện có:
  - `tt_chao_gia_id`
  - `tt_chung_id`
  - `lo_thau_id`
  - `ThoiDiemBDCG`
  - `ThoiDiemKTCG`
  - `GiaDuToanPhanLo`
  - `GiaTranVND`
  - `BuocGiaVND`
- `LoThau` hiện có:
  - `lo_thau_id`
  - `MaPhan`
  - `TenPhan`
- `ThongTinHangHoa` hiện có:
  - `hang_hoa_id`
  - `tt_chung_id`
  - `TenHangHoa`
  - `KyMaHieu`
  - `NhanHieu`
  - `NamSanXuat`
  - `XuatXu`
  - `HangSanXuat`
  - `ThongSoKyThuat`
  - `DonViTinh`
  - `KhoiLuong`
  - `DonGiaTrungThau`
  - `ThoiGianGiaoHangSomNhat`
  - `ThoiGianGiaoHangMuonNhat`
  - `DiaDiemGiaoHang`
  - `YeuCauKhac`
- `ChuDauTu` hiện có:
  - `chu_dau_tu_id`
  - `MaChuDauTu`
  - `TenChuDauTu`
- `BenMoiThau` hiện có:
  - `ben_moi_thau_id`
  - `MaBenMoiThau`
  - `TenBenMoiThau`
- `ThongTinGoiThau` được thêm:
  - `chu_dau_tu_id`
  - `ben_moi_thau_id`

## Mapping đã khai báo

- `ThongTinChaoGia`:
  - `reofferOpenDate -> ThoiDiemBDCG`
  - `reofferCloseDate -> ThoiDiemKTCG`
  - `lotEstimatePrice -> GiaDuToanPhanLo`
  - `priceInit -> GiaTranVND`
  - `priceStep -> BuocGiaVND`
- `LoThau`:
  - `lotNo -> MaPhan`
  - `lotName -> TenPhan`
- `ThongTinHangHoa`:
  - `name -> TenHangHoa`
  - `code -> KyMaHieu`
  - `brand -> NhanHieu`
  - `manufactureYear -> NamSanXuat`
  - `goodsOrigin -> XuatXu`
  - `manufacture -> HangSanXuat`
  - `specification -> ThongSoKyThuat`
  - `uom -> DonViTinh`
  - `qty -> KhoiLuong`
  - `unitPrice -> DonGiaTrungThau`
  - `earliestDeliveryDate -> ThoiGianGiaoHangSomNhat`
  - `laterDeliveryDate -> ThoiGianGiaoHangMuonNhat`
  - `projectPlace -> DiaDiemGiaoHang`
  - `otherRequirement -> YeuCauKhac`
- `ChuDauTu`:
  - `investorCode -> MaChuDauTu`
  - `investorName -> TenChuDauTu`
- `BenMoiThau`:
  - `procuringEntityCode -> MaBenMoiThau`
  - `procuringEntityName -> TenBenMoiThau`

## File đã thay đổi

- `src/db/procurementSchema.js`
- `src/db/procurementFieldMapping.js`
- `test/procurementSchema.test.js`
- `test/procurementFieldMapping.test.js`
- `README.md`

## Xác minh

- Đã chạy `npm test`.
- Kết quả: 17/17 test pass.
- Đã chạy `npm run db:reset:procurement-schema`.
- Database: `WareHouseV2`.
- Log reset: `src/data/log/db-reset-procurement-schema-2026-06-03T05-31-28-959Z.log`.
- Query metadata xác nhận các bảng/cột mới đã có trong SQL Server.
- Query `sys.foreign_keys` xác nhận 3 FK mới:
  - `FK_ThongTinChaoGia_LoThau`
  - `FK_ThongTinGoiThau_ChuDauTu`
  - `FK_ThongTinGoiThau_BenMoiThau`

## Quyết định kiến trúc

- Chỉ xóa cột cũ ở các bảng được người dùng gửi mapping đầy đủ.
- `ThongTinGoiThau` chỉ được thêm khóa nối sang `ChuDauTu` và `BenMoiThau`; các cột nghiệp vụ cũ của bảng này vẫn giữ vì chưa có mapping thay thế đầy đủ trong yêu cầu hiện tại.
- Mapping tiếp tục nằm trong `src/db/procurementFieldMapping.js`, không đưa logic cột nghiệp vụ vào scan/detail module.

## Rủi ro còn lại

- Chưa có importer nghiệp vụ để ghi dữ liệu sạch vào các bảng này.
- Nếu sau này người dùng gửi mapping đầy đủ cho `ThongTinGoiThau`, cần xóa tiếp các cột cũ của bảng đó và cập nhật mapper tương ứng.
- Các kiểu ngày/tiền đang dùng `DATETIME` và `DECIMAL`; nếu source trả về chuỗi không chuẩn, mapper nghiệp vụ cần normalize trước khi insert.
