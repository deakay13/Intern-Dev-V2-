# Báo cáo tác vụ: đối chiếu bảng với hình và sửa DonViGiaThau

## Mục tiêu

- Kiểm tra 6 bảng trong DB thật so với hình người dùng gửi.
- Sửa lệch tên cột nếu có.

## Kết quả đối chiếu

- `THONG_BAO_MOI_THAU`: đúng.
- `HO_SO_MOI_THAU`: đúng.
- `THONG_TIN_CHUNG`: đúng.
- `THONG_TIN_CO_BAN`: đúng.
- `TT_CHUNG_KHLCNT`: đúng.
- `THONG_TIN_GOI_THAU`: lệch 1 cột, đã sửa.

## Lệch đã sửa

- Trước: `DonviGiaThau`.
- Sau: `DonViGiaThau`.

## Thay đổi

- Cập nhật `src/db/procurementSchema.js`.
- Cập nhật `test/procurementSchema.test.js`.
- Rename cột trong SQL Server bằng tên tạm vì collation không phân biệt hoa/thường.

## Kiểm chứng

- Đã chạy `node --check src/db/procurementSchema.js`: pass.
- Đã chạy `npm test`: 12 test pass.
- Đã query `INFORMATION_SCHEMA.COLUMNS`: cột hiện là `DonViGiaThau`.
