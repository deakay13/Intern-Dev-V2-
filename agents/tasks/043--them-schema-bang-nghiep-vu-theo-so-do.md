# Báo cáo tác vụ: thêm schema bảng nghiệp vụ theo sơ đồ

## Mục tiêu

- Tạo cấu trúc bảng theo sơ đồ người dùng gửi.
- Chưa chạy kết nối SQL Server thật.
- Giữ schema ở dạng code DDL để sau này `db:setup` tạo bảng.

## Thay đổi

- Thêm `src/db/procurementSchema.js`.
- Cập nhật `src/db/setupDatabase.js` để sau này khi chạy `npm run db:setup` sẽ tạo thêm các bảng nghiệp vụ.
- Cập nhật `README.md` với danh sách bảng theo sơ đồ.
- Thêm `test/procurementSchema.test.js`.

## Bảng được khai báo

- `THONG_BAO_MOI_THAU`
- `THONG_TIN_CHUNG`
- `THONG_TIN_GOI_THAU`
- `DIA_DIEM_THGT`
- `LO_THAU`
- `THONG_TIN_HOP_DONG`
- `NHA_THAU_TRUNG_THAU`
- `GIA_TRUNG_THAU_HANG_HOA`
- `THONG_TIN_CHAO_GIA`
- `THONG_TIN_CHI_TIET_HOP_DONG`
- `CHU_DAU_TU`
- `NHA_THAU`
- `THONG_TIN_DU_THAU`
- `THONG_TIN_QUYET_DINH_PHE_DUYET`
- `BEN_MOI_THAU`
- `TT_CHUNG_KHLCNT`

## Thiết kế hiện tại

- Vì hình chỉ có tên bảng, các bảng đang là skeleton.
- Mỗi bảng có `id`, các cột id tham chiếu dạng thường, `sourceRecordKey`, `rawJson`, `createdAt`, `updatedAt`.
- Chưa tạo foreign key; người dùng sẽ bổ sung quan hệ sau.
- Cột nghiệp vụ cụ thể sẽ bổ sung sau khi chốt mapping từ JSON detail.

## Kiểm chứng

- Đã chạy `node --check src/db/procurementSchema.js`: pass.
- Đã chạy `node --check src/db/setupDatabase.js`: pass.
- Đã chạy `npm test`: 11 test pass.

## Chưa thực hiện

- Chưa chạy `npm run db:setup`.
- Chưa kết nối SQL Server thật.
- Chưa map dữ liệu vào các bảng nghiệp vụ này.
