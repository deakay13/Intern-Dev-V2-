# Bỏ bảng không cần và rút gọn bảng trung gian

## Mục tiêu

- Bỏ bảng `CachThucDuThau`.
- Bỏ bảng `FilePdfYeuCauKyThuat`.
- Rút gọn `ThongBaoMoiThau` và `ThongTinChung` để chỉ giữ khóa chính/khóa ngoại vì đây là bảng trung gian.

## Thay đổi schema

- Xóa khỏi schema tạo mới:
  - `CachThucDuThau`
  - `FilePdfYeuCauKyThuat`
- Giữ hai bảng này trong danh sách drop để `db:reset:procurement-schema` dọn sạch DB cũ nếu còn tồn tại.
- Xóa các FK không còn dùng:
  - `FK_CachThucDuThau_ThongTinChung`
  - `FK_FilePdfYeuCauKyThuat_HoSoMoiThau`
- `ThongBaoMoiThau` hiện chỉ còn:
  - `tbmt_id`
  - `goi_thau_id`
- `ThongTinChung` hiện chỉ còn:
  - `tt_chung_id`
  - `tbmt_id`
- Gỡ unique constraint phụ trên hai bảng trung gian:
  - `UQ_ThongBaoMoiThau_goi_thau_id`
  - `UQ_ThongTinChung_tbmt_id`

## File đã thay đổi

- `src/db/procurementSchema.js`
- `test/procurementSchema.test.js`
- `README.md`

## Xác minh

- Đã chạy `npm test`.
- Kết quả: 18/18 test pass.
- Đã chạy `npm run db:reset:procurement-schema`.
- Database: `WareHouseV2`.
- Log reset: `src/data/log/db-reset-procurement-schema-2026-06-03T06-55-45-248Z.log`.
- Query metadata xác nhận:
  - `ThongBaoMoiThau` chỉ còn `tbmt_id`, `goi_thau_id`.
  - `ThongTinChung` chỉ còn `tt_chung_id`, `tbmt_id`.
  - `CachThucDuThau` không còn trong DB.
  - `FilePdfYeuCauKyThuat` không còn trong DB.
  - Số bảng nghiệp vụ hiện tại: 19.
- Query FK xác nhận:
  - `FK_ThongBaoMoiThau_ThongTinGoiThau` vẫn còn.
  - `FK_ThongTinChung_ThongBaoMoiThau` vẫn còn.

## Quyết định kiến trúc

- Hai bảng trung gian không cần mapping nghiệp vụ vì chỉ làm nhiệm vụ nối quan hệ.
- Các bảng bị bỏ vẫn nằm trong danh sách cleanup để thao tác reset có tính lặp lại và không để rác schema cũ.
- Không động tới bảng raw/import vì pipeline hiện vẫn phụ thuộc vào chúng.

## Rủi ro còn lại

- Nếu sau này cần lưu thông tin file PDF kỹ thuật hoặc cách thức dự thầu, phải tạo lại bảng hoặc đưa trường đó vào bảng nghiệp vụ khác.
- Reset schema đã xóa dữ liệu trong nhóm bảng nghiệp vụ, bảng raw/import vẫn được giữ lại.
