# Báo cáo import file YCKT đã xử lý vào HoSoMoiThau

## Mục tiêu

Thêm luồng import metadata file YCKT đã xử lý vào database bằng các cột sẵn có của bảng `HoSoMoiThau`, nối đúng mã theo `notifyNo -> HoSoMoiThau.tbmtId`.

## Quyết định kỹ thuật

- Không tạo bảng mới vì yêu cầu sử dụng cột sẵn có.
- Không lưu binary PDF vào SQL Server.
- Chỉ cập nhật `HoSoMoiThau.FileTaiLieu` bằng JSON payload có namespace `hsmt-yckt-processed-files`.
- Chỉ nhận row download đủ điều kiện:
  - `status = "selected"`;
  - `selectionStatus = "selected"`;
  - `contentValidationStatus = "valid_pdf"`;
  - có `selectedPdfPath`;
  - có `selectedPdfSha256`;
  - file local còn tồn tại, magic bytes là `%PDF-`, và SHA-256 khớp manifest.
- OCR là metadata bổ sung: nếu OCR result thành công và OCR PDF local valid thì ghi kèm; nếu OCR PDF local lỗi thì vẫn import selected PDF gốc hợp lệ nhưng không đánh dấu OCR usable.
- Nếu `tbmtId` không tồn tại trong `HoSoMoiThau`, importer không gắn bừa mà log `unmatched`.

## File thay đổi

- `src/db/hsmtYcktFileMapper.js`
  - Thêm mapper thuần cho download manifest/OCR result sang payload `FileTaiLieu`.
- `src/db/importHsmtYcktFiles.js`
  - Thêm CLI import `db:import:hsmt-yckt-files`.
  - Đọc `yckt-download-manifest.ndjson` và `hsmt-yckt-ocr-results.ndjson`.
  - Validate PDF local trước khi update DB.
  - Update `HoSoMoiThau.FileTaiLieu` theo `tbmtId`.
- `package.json`
  - Thêm script `db:import:hsmt-yckt-files`.
- `src/logging/flowLogContext.js`
  - Thêm context log `8.2` cho import file YCKT.
- `src/microservices/pipelineTopology.js`
  - Cập nhật mô tả DB import service có đọc manifest YCKT/OCR và cập nhật `FileTaiLieu`.
- `test/hsmtYcktFileImport.test.js`
  - Thêm test mapper và SQL query generation không cần SQL Server live.
- `test/jobLogFile.test.js`
  - Cập nhật danh sách flow log context.
- `test/microservicesTopology.test.js`
  - Kiểm tra DB import service đọc manifest YCKT.
- `README.md`
  - Thêm lệnh import file YCKT vào danh sách vận hành.

## Kiểm chứng

- Targeted test:
  - `npm.cmd test -- test/hsmtYcktFileImport.test.js test/jobLogFile.test.js test/microservicesTopology.test.js`
  - Kết quả: 14/14 pass.
- Full test:
  - `npm.cmd test`
  - Kết quả: 150/150 pass.
- Chạy import thật:
  - `npm.cmd run db:import:hsmt-yckt-files`
  - Kết quả: chưa chạy vào DB được vì `.env` thiếu `DB_USER` và `DB_PASSWORD`.

## Cách chạy lại sau khi cấu hình DB

```powershell
npm.cmd run db:setup
npm.cmd run db:import:procurement -- all
npm.cmd run db:import:contract-po
npm.cmd run db:import:hsmt-yckt-files
```

## Rủi ro còn lại

- `FileTaiLieu` trước đó có thể đang chứa raw `formValue`; importer bảo toàn giá trị cũ trong trường `previousFileTaiLieu` của payload mới để tránh mất audit, nhưng downstream cần đọc payload mới theo `processedYcktFiles`.
- Import live phụ thuộc DB credentials và dữ liệu `HoSoMoiThau` đã được import trước. Nếu chưa có row `tbmtId`, mã đó sẽ bị skip dạng `unmatched`.
