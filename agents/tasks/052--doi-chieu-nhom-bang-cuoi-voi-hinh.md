# Báo cáo tác vụ: đối chiếu nhóm bảng cuối với hình

## Mục tiêu

- Kiểm tra các bảng:
  - `GIA_TRUNG_THAU_HANG_HOA`
  - `LO_THAU`
  - `THONG_TIN_CHI_TIET_HOP_DONG`
  - `CHU_DAU_TU`
  - `BEN_MOI_THAU`
  - `NHA_THAU`
- Đối chiếu tên cột và thứ tự cột với hình người dùng gửi.

## Kết quả

- `GIA_TRUNG_THAU_HANG_HOA`: đúng.
- `LO_THAU`: đúng.
- `THONG_TIN_CHI_TIET_HOP_DONG`: đúng.
- `CHU_DAU_TU`: đúng.
- `BEN_MOI_THAU`: đúng.
- `NHA_THAU`: đúng.

## Kiểm chứng

- Đã query `INFORMATION_SCHEMA.COLUMNS` trong database `WareHouseV2`.
- Không cần sửa schema hoặc chạy lại `db:setup`.

## Ghi chú

- Tên bảng trong DB đang dùng dạng có gạch dưới theo schema hiện tại.
- Nội dung kiểm tra tập trung vào cột DB theo hình.
