# Báo cáo tác vụ: chạy DB setup tạo bảng thật

## Mục tiêu

- Chạy `npm run db:setup` để tạo database/schema/table thật trong SQL Server theo `.env`.
- Kiểm tra bảng đã xuất hiện trong database.
- Xác nhận các bảng nghiệp vụ chưa có foreign key.

## Kết quả chạy

- Database: `WareHouseV2`.
- Schema: `dbo`.
- Lần chạy setup hoàn tất trong khoảng 1.2 giây.
- Chạy lại setup lần hai vẫn thành công, chứng minh script idempotent với bảng đã tồn tại.

## Bảng đã thấy trong SQL Server

- `BEN_MOI_THAU`
- `CHU_DAU_TU`
- `DIA_DIEM_THGT`
- `GIA_TRUNG_THAU_HANG_HOA`
- `ImportRun`
- `LO_THAU`
- `NHA_THAU`
- `NHA_THAU_TRUNG_THAU`
- `THONG_BAO_MOI_THAU`
- `THONG_TIN_CHAO_GIA`
- `THONG_TIN_CHI_TIET_HOP_DONG`
- `THONG_TIN_CHUNG`
- `THONG_TIN_DU_THAU`
- `THONG_TIN_GOI_THAU`
- `THONG_TIN_HOP_DONG`
- `THONG_TIN_QUYET_DINH_PHE_DUYET`
- `ThongTinThauDetailRaw`
- `ThongTinThauDetailRawStaging`
- `TT_CHUNG_KHLCNT`

## Kiểm chứng

- Đã query `INFORMATION_SCHEMA.TABLES`: thấy các bảng trên.
- Đã query `sys.foreign_keys` cho nhóm bảng nghiệp vụ: kết quả rỗng, đúng yêu cầu chưa tạo mối liên hệ.

## Ghi chú

- Không ghi mật khẩu `.env` vào báo cáo.
- Chưa import dữ liệu vào các bảng.
