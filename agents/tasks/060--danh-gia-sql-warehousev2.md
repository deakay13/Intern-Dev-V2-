# Đánh giá SQL `HeThongQuanLyDauThauV2.sql` cho database `WareHouseV2`

## Mục tiêu

- Đọc file `D:\HeThongQuanLyDauThauV2.sql`.
- Đánh giá khả năng dùng SQL này để làm lại bảng và liên kết trong database cấu hình bởi `.env`, hiện là `WareHouseV2`.
- Chưa chạy thay đổi phá hủy dữ liệu trên SQL Server.

## Kết quả đọc SQL

- File SQL hiện tạo database tên `HeThongQuanLyDauThauV2`, không phải `WareHouseV2`.
- SQL có `CREATE DATABASE`, `USE`, 18 bảng nghiệp vụ và các ràng buộc `FOREIGN KEY`.
- Tên bảng/cột trong SQL khác đáng kể với schema nghiệp vụ hiện tại của repo.
- SQL có các bảng như:
  - `CachThucDuThau`
  - `DiaDiemThucHien`
  - `FilePdfYeuCauKyThuat`
  - `HoSoMoiThau`
  - `KetQuaChaoGiaTrucTiep`
  - `KetQuaLuaChonNhaThau`
  - `ThongBaoMoiThau`
  - `ThongTinChaoGia`
  - `ThongTinChung`
  - `ThongTinChungCuaKhlcnt`
  - `ThongTinChuYeuHopDong`
  - `ThongTinCoBan`
  - `ThongTinDuThau`
  - `ThongTinGoiThau`
  - `ThongTinHangHoa`
  - `ThongTinNhaThauTrungThau`
  - `ThongTinQuyetDinhPheDuyet`

## So sánh với hệ thống hiện tại

- Repo hiện có `src/db/procurementSchema.js` để tạo bảng nghiệp vụ theo tên dạng `THONG_TIN_GOI_THAU`, `NHA_THAU`, `CHU_DAU_TU`, `BEN_MOI_THAU`, v.v.
- Repo hiện cũng có nhóm bảng raw/import:
  - `ImportRun`
  - `ThongTinThauDetailRaw`
  - `ThongTinThauDetailRawStaging`
- Các bảng raw/import đang phục vụ luồng staging, bulk insert và MERGE. Không nên xóa khi chỉ thay schema nghiệp vụ.

## Đánh giá

- Có thể áp dụng SQL này cho `WareHouseV2`, nhưng cần sửa tên database trong SQL hoặc chuyển SQL thành hàm tạo schema dùng `DB_CONFIG.database`.
- Không nên chạy trực tiếp file SQL nguyên bản vì nó sẽ tạo database `HeThongQuanLyDauThauV2`, lệch với `.env`.
- Nếu áp dụng nguyên bản vào `WareHouseV2`, cần quyết định rõ là thay thế toàn bộ schema nghiệp vụ hiện tại hay chỉ lấy quan hệ FK để tham khảo.

## Quyết định kiến trúc đề xuất

- Giữ database đích theo `.env`: `WareHouseV2`.
- Không thay các bảng raw/import đang dùng cho pipeline.
- Tách schema nghiệp vụ mới thành module riêng hoặc thay `procurementSchema.js` sau khi người dùng xác nhận.
- Chỉ DROP/CREATE các bảng nghiệp vụ khi đã có xác nhận vì đây là thao tác phá hủy dữ liệu.

## Xác minh

- Đã đọc metadata file SQL.
- Đã quét `CREATE DATABASE`, `CREATE TABLE`, `PRIMARY KEY`, `FOREIGN KEY`, `REFERENCES`.
- Đã đối chiếu với module `src/db/procurementSchema.js` và `src/db/setupDatabase.js`.
- Chưa chạy `npm test` vì chưa thay đổi hành vi code.
- Chưa chạy `pnpm run db:setup` vì chưa được xác nhận áp dụng schema mới vào DB thật.

## Rủi ro còn lại

- Nếu thay schema nghiệp vụ theo SQL mới, mapper/import vào các bảng nghiệp vụ hiện tại sẽ phải thiết kế lại.
- Nếu thêm FK sớm khi dữ liệu raw chưa được làm sạch, import có thể lỗi do thiếu bản ghi cha.
- Nếu DROP bảng hiện có mà chưa backup, dữ liệu nghiệp vụ cũ trong `WareHouseV2` sẽ mất.
