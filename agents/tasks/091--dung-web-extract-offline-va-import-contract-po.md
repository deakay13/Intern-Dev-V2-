# Task 091 - Dừng web, extract offline và import Contract PO

## Mục tiêu

- Dừng job tải web khi luồng Hồ Sơ/Contract PO có dấu hiệu bị chặn.
- Không gọi thêm endpoint.
- Giải nén các file `.gz` Contract PO đã tải sẵn.
- Mapping dữ liệu Hồ Sơ/Contract PO vào database `WareHouseV2` để kiểm tra thử.

## Thay đổi đã thực hiện

- Dừng đúng job nền:
  - `npm run scan:gzip:hoso`
  - `node src/scan/fetchHoSoGzip.js`
- Thêm script offline:
  - `npm run scan:gzip:hoso:extract`
  - Chỉ đọc `src/data/json/04-ho-so/detail/gzip/*.gz`.
  - Không lấy token và không gọi web.
- Thêm importer Contract PO:
  - `npm run db:import:contract-po`
  - Import vào `ChuDauTu`, `NhaThau`, `ThongTinGoiThau`, `ThongTinChuYeuHopDong`, `ThongTinChiTietHopDong`.
- Cập nhật schema:
  - Bỏ unique `UQ_hopdong_goithau` để một gói thầu có thể có nhiều hợp đồng.
  - Bỏ `TEXTIMAGE_ON` khỏi `ThongTinChuYeuHopDong` vì bảng này không còn cột MAX.
  - Giữ `ThongTinChiTietHopDong` nối với `ThongTinChuYeuHopDong`.
- Cập nhật helper SQL identifier để hỗ trợ tên cột Unicode như `GiaSauThue_VNĐ`.
- Cập nhật README với lệnh recovery offline và import Contract PO.

## File đã thay đổi

- `package.json`
- `README.md`
- `src/scan/extractHoSoGzip.js`
- `src/db/importContractPoRecords.js`
- `src/db/procurementSchema.js`
- `src/db/sqlIdentifiers.js`
- `test/importContractPoRecords.test.js`
- `test/procurementSchema.test.js`

## Kết quả chạy thực tế

- Extract offline:
  - Log: `src/data/log/contract-po-extract-offline-2026-06-05T10-08-16-471Z.log`
  - Expected contract detail: `28673`
  - Detail gzip đã có: `6201`
  - Detail rows extracted: `6201`
  - Detail còn thiếu: `22472`
  - File lỗi: `0`
  - Thời gian: `2.187s`
- Setup DB:
  - Log: `src/data/log/db-setup-2026-06-05T10-04-34-510Z.log`
  - Database: `WareHouseV2`
  - Schema: `dbo`
  - Thời gian: `1.196s`
- Import Contract PO:
  - Log: `src/data/log/db-import-contract-po-2026-06-05T10-11-03-067Z.log`
  - Source rows: `6201`
  - Insert `ChuDauTu`: `418`
  - Insert `NhaThau`: `913`
  - Insert `ThongTinGoiThau`: `487`
  - Insert `ThongTinChuYeuHopDong`: `6201`
  - Insert `ThongTinChiTietHopDong`: `6201`
  - Skipped contracts: `0`
  - Thời gian: `27.981s`

## Kiểm tra DB sau import

- `ChuDauTu`: `418`
- `NhaThau`: `913`
- `ThongTinGoiThau`: `487`
- `ThongTinChuYeuHopDong`: `6201`
- `ThongTinChiTietHopDong`: `6201`

## Verification

- `npm test`: pass `35/35`.
- Đã query trực tiếp SQL Server để xác nhận count sau import.

## Quyết định kiến trúc

- Chọn extract offline dạng gọn thay vì bung full raw detail JSON.
- Lý do:
  - Raw `.gz` vẫn giữ đầy đủ dữ liệu nguồn.
  - File full extracted đã phình khoảng `1.6GB` vì chứa field lớn như `lotResultDTO`.
  - Import DB chỉ cần các field đã mapping cho bảng hợp đồng.
- Trade-off:
  - `contract-po-detail.json` hiện là JSON phục vụ mapping/import, không phải bản full raw của response.
  - Nếu cần phân tích raw đầy đủ, đọc trực tiếp từ `.gz`.

## Rủi ro còn lại

- Luồng web chưa tải đủ toàn bộ detail Contract PO vì đang có `22472` contract detail chưa có `.gz`.
- Import hiện mới là import thử phần đã tải được, chưa phải full dataset.
- Nếu cần import lặp nhiều lần vào DB đã có dữ liệu, nên bổ sung upsert/merge theo mã hợp đồng hoặc id hợp đồng gốc.
