# Preview mapping nghiệp vụ từ ba nhóm JSON
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Đánh giá khả năng map dữ liệu từ 3 nhóm JSON đã tải: `ttc-ldt`, `ttc-vk-adb`, `detail`.
- Tạo trước các file JSON preview theo đúng tên bảng nghiệp vụ trong SQL Server để kiểm tra trước khi import thật.
- Không ghi dữ liệu nghiệp vụ vào database ở bước này.

## Thay đổi

- Thêm `OUTPUT_PATHS.procurementMappedDir` trong `src/config/appConfig.js`.
- Thêm script `npm run db:preview:procurement` trong `package.json`.
- Thêm `src/db/procurementPreviewMapper.js`:
  - Đọc mapping khai báo từ `procurementFieldMapping.js`.
  - Sinh bucket theo từng bảng nghiệp vụ.
  - Tạo khóa preview như `goi_thau_id`, `tbmt_id`, `tt_chung_id` để nhìn quan hệ bảng.
  - Tách bảng dimension `ChuDauTu`, `BenMoiThau`, `NhaThau`.
  - Parse `formValue.Table` để sinh `ThongTinHangHoa`.
  - Sinh thống kê coverage theo cột.
- Thêm `src/db/exportProcurementMappedPreview.js`:
  - Đọc `src/data/json/by-bidform/*.json`.
  - Đọc `src/data/json/detail/extracted/*.json`.
  - Ghi full preview, sample preview và manifest.
- Thêm test `test/procurementPreviewMapper.test.js`.
- Cập nhật `README.md` với lệnh và luồng preview mapping.

## Output đã tạo

- `src/data/json/procurement-mapped/manifest.json`.
- `src/data/json/procurement-mapped/ttc-ldt.json`.
- `src/data/json/procurement-mapped/ttc-ldt.sample.json`.
- `src/data/json/procurement-mapped/ttc-vk-adb.json`.
- `src/data/json/procurement-mapped/ttc-vk-adb.sample.json`.
- `src/data/json/procurement-mapped/detail.json`.
- `src/data/json/procurement-mapped/detail.sample.json`.

## Kết quả chạy thử

- `ttc-ldt`: 8.081 metadata, 8.081 detail.
  - `ThongTinGoiThau`: 8.081.
  - `ThongTinChaoGia`: 14.765.
  - `LoThau`: 14.589.
  - `DiaDiem`: 9.580.
  - `ThongTinHangHoa`: 0.
  - `KetQuaChaoGiaTrucTuyen`: 0.
- `ttc-vk-adb`: 6 metadata, 6 detail.
  - `ThongTinGoiThau`: 6.
  - `ThongTinChaoGia`: 7.
  - `LoThau`: 7.
  - `DiaDiem`: 6.
  - `ThongTinHangHoa`: 0.
  - `KetQuaChaoGiaTrucTuyen`: 0.
- `detail`: 1.913 metadata, 1.913 detail.
  - `ThongTinGoiThau`: 1.913.
  - `KetQuaChaoGiaTrucTuyen`: 29.495.
  - `ThongTinChaoGia`: 35.766.
  - `LoThau`: 35.766.
  - `ThongTinHangHoa`: 98.537.
  - `NhaThau`: 10.845.

## Đánh giá

- Nhóm `detail` là nguồn tốt nhất cho dữ liệu hàng hóa, nhà thầu và kết quả chào giá trực tuyến.
- Hai nhóm `ttc-ldt` và `ttc-vk-adb` hiện map tốt metadata gói thầu, kế hoạch, dự thầu, quyết định, địa điểm và lô thầu.
- `ThongTinChuYeuHopDong` chưa có mapping được chốt nên preview để trống.
- `ThanhTien` trong `KetQuaLuaChonNhaThau` đang null ở dữ liệu hiện tại vì mapping đang bám đúng yêu cầu `totalPrice -> ThanhTien`, trong khi nhiều `formValue.Table` thực tế dùng `subTotal` hoặc `totalM`.
- `DonGiaTrungThau` trong `KetQuaLuaChonNhaThau` có dữ liệu chủ yếu ở nhóm `detail`; cần xác nhận lại nghiệp vụ vì một gói có thể có nhiều hàng hóa, còn bảng `KetQuaLuaChonNhaThau` hiện unique theo `goi_thau_id`.

## Kế hoạch import DB thật sau khi duyệt preview

- Bước 1: Chốt lại các mapping còn nghi vấn, nhất là `ThanhTien`, `DonGiaTrungThau` và `ThongTinChuYeuHopDong`.
- Bước 2: Tạo mapper nghiệp vụ chính thức tái dùng logic preview nhưng trả row theo batch để tiết kiệm RAM.
- Bước 3: Import theo thứ tự cha trước con:
  - `ChuDauTu`, `BenMoiThau`, `NhaThau`.
  - `ThongTinGoiThau`.
  - `ThongBaoMoiThau`, `ThongTinChung`.
  - Các bảng con theo `goi_thau_id`, `tbmt_id`, `tt_chung_id`.
- Bước 4: Dùng staging table + bulk insert + `MERGE` cho từng bảng để chạy lại nhiều lần không trùng dữ liệu.
- Bước 5: Ghi log import theo từng bảng, số dòng đọc/stage/insert/update và lỗi mapping nếu có.
- Bước 6: Thêm test mapper và SQL generation trước khi chạy với SQL Server thật.

## Kiểm tra

- Đã chạy `npm test`: 19 test pass.
- Đã chạy `node --check src/db/exportProcurementMappedPreview.js`.
- Đã chạy `npm run db:preview:procurement`.
- Log preview mới nhất: `src/data/log/db-preview-procurement-2026-06-03T08-48-51-505Z.log`.
- Thời gian tạo preview: 40,441 giây.
