# Báo cáo tác vụ: drop và tạo lại bảng nghiệp vụ theo cột mới

## Mục tiêu

- Drop các bảng nghiệp vụ đã tạo trước đó.
- Chạy lại `db:setup` để tạo bảng theo schema mới trong code.
- Kiểm tra các cột của 4 bảng vừa cập nhật.

## Đã drop

- Chỉ drop nhóm bảng nghiệp vụ theo sơ đồ.
- Không drop:
  - `ImportRun`
  - `ThongTinThauDetailRaw`
  - `ThongTinThauDetailRawStaging`

## Đã tạo lại

- Chạy `npm run db:setup`: pass.
- Database: `WareHouseV2`.
- Schema: `dbo`.

## Cột đã xác nhận trong DB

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

- Bảng `sysdiagrams` có sẵn trong DB, không phải bảng do hệ thống tạo.
- Chưa tạo foreign key theo yêu cầu.
