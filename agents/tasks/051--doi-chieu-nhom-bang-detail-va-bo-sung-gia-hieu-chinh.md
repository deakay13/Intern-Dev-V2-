# Báo cáo tác vụ: đối chiếu nhóm bảng detail và bổ sung giá hiệu chỉnh

## Mục tiêu

- Kiểm tra các bảng người dùng gửi trong hình:
  - `THONG_TIN_DU_THAU`
  - `THONG_TIN_QUYET_DINH_PHE_DUYET`
  - `THONG_TIN_CHAO_GIA`
  - `THONG_TIN_HOP_DONG`
  - `DIA_DIEM_THGT`
  - `NHA_THAU_TRUNG_THAU`
- Sửa phần còn lệch để DB thật khớp hình.

## Kết quả đối chiếu

- 5 bảng đúng:
  - `THONG_TIN_DU_THAU`
  - `THONG_TIN_QUYET_DINH_PHE_DUYET`
  - `THONG_TIN_CHAO_GIA`
  - `THONG_TIN_HOP_DONG`
  - `DIA_DIEM_THGT`
- `NHA_THAU_TRUNG_THAU` thiếu `giaDuThauHieuChinh`.

## Thay đổi

- Cập nhật `src/db/procurementSchema.js`.
- Cập nhật `test/procurementSchema.test.js`.
- Drop riêng bảng rỗng `NHA_THAU_TRUNG_THAU`.
- Chạy lại `npm run db:setup` để tạo bảng đúng thứ tự cột.

## Kiểm chứng

- Đã chạy `node --check src/db/procurementSchema.js`: pass.
- Đã chạy `npm test`: 12 test pass.
- Đã query `INFORMATION_SCHEMA.COLUMNS`: thấy `giaDuThauHieuChinh` ở vị trí 12, giữa `thoiGianCapNhatChaoGia` và `thoiDiemChaoGia`.
