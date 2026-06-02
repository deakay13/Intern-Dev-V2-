# Báo cáo tác vụ: cập nhật cột bảng nghiệp vụ đợt 1

## Mục tiêu

- Thay schema tạo mới cho các bảng đầu theo danh sách cột người dùng cung cấp.
- Chưa chạy thay đổi trực tiếp trên DB thật vì các bảng đã tồn tại; drop/recreate là thao tác có thể mất dữ liệu.

## Thay đổi

- Cập nhật `src/db/procurementSchema.js`.
- Cập nhật `test/procurementSchema.test.js`.
- Cập nhật `README.md`.

## Cột đã cập nhật

- `THONG_BAO_MOI_THAU`:
  - `Id`
  - `IdTTC`
  - `IdHSMT`
- `HO_SO_MOI_THAU`:
  - `IdHSMT`
  - `IdTBMT`
  - `Phan2YeuCauKyThuat`
  - `MauDuLieu`
  - `FileTaiLieu`
- `THONG_TIN_CHUNG`:
  - `IdTTC`
  - `IdTTGT`
- `THONG_TIN_CO_BAN`:
  - `IdTTCB`
  - `MaTbmt`
  - `NgayDangTaiThau`
  - `idTTCKHLCNT`

## Ghi chú

- Dòng `NgayDangTaiThauidTTCKHLCNT` được hiểu là 2 cột: `NgayDangTaiThau` và `idTTCKHLCNT`.
- Schema vẫn chưa tạo foreign key.
- `db:setup` hiện chỉ tạo bảng nếu bảng chưa tồn tại, nên chưa tự thay cột trong DB đã tạo trước đó.

## Kiểm chứng

- Đã chạy `node --check src/db/procurementSchema.js`: pass.
- Đã chạy `npm test`: 12 test pass.
