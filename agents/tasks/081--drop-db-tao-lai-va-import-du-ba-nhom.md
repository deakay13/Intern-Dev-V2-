# Drop database, tạo lại và import đủ ba nhóm
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Drop hẳn database theo `DB_DATABASE`.
- Tạo lại database/schema/table từ đầu.
- Import đủ 3 nhóm dữ liệu nghiệp vụ:
  - `ttc-ldt`
  - `ttc-vk-adb`
  - `detail`
- Đảm bảo rule dữ liệu hiện tại vẫn đúng:
  - Field không tồn tại sau khi dò alias -> `"Không có dữ liệu"`.
  - Field tồn tại nhưng `null` -> SQL `NULL`.
  - Field tồn tại nhưng chuỗi rỗng/khoảng trắng -> `""`.

## Thay đổi đã thực hiện

- Thêm `src/db/dropDatabase.js`:
  - Kết nối `master`.
  - Chặn drop database hệ thống: `master`, `model`, `msdb`, `tempdb`.
  - Nếu database tồn tại thì chạy `ALTER DATABASE ... SET SINGLE_USER WITH ROLLBACK IMMEDIATE`.
  - Sau đó chạy `DROP DATABASE`.
  - Ghi log vào `src/data/log/db-drop-*.log`.

- Cập nhật `package.json`:
  - Thêm lệnh `npm run db:drop`.

- Cập nhật `src/db/importProcurementPreviewGroup.js`:
  - Hỗ trợ `npm run db:import:procurement-preview -- all`.
  - Khi import `all`, importer kiểm tra bảng nghiệp vụ rỗng một lần rồi import tuần tự `ttc-ldt`, `ttc-vk-adb`, `detail`.
  - Mỗi group có identity/FK map riêng để tránh lệch khóa nội bộ.
  - FK placeholder `""` hoặc `"Không có dữ liệu"` được chuẩn hóa thành SQL `NULL` trước khi remap identity.

- Cập nhật `src/db/procurementPreviewMapper.js`:
  - Không dùng marker `"Không có dữ liệu"` làm khóa kỹ thuật.
  - Nếu thiếu toàn bộ identifier như `bidId`, `notifyId`, `notifyNo`, mapper dùng fallback ổn định theo group/index, ví dụ `ttc-ldt:goi-thau:1`.

- Cập nhật test:
  - `test/dropDatabase.test.js`
  - `test/importProcurementPreviewGroup.test.js`
  - `test/procurementPreviewMapper.test.js`

- Cập nhật `README.md`:
  - Thêm lệnh `db:drop`.
  - Thêm quy trình import sạch đủ 3 nhóm:
    - `npm run db:preview:procurement -- all`
    - `npm run db:drop`
    - `npm run db:setup`
    - `npm run db:import:procurement-preview -- all`

## Sự cố đã gặp và xử lý

Lần import `all` đầu tiên fail với lỗi:

- Constraint: `PK_ThongTinGoiThau`
- Lý do: một số record thiếu toàn bộ identifier, mapper dùng nhầm `"Không có dữ liệu"` làm `goi_thau_id`, dẫn tới trùng khóa chính.

Đã xử lý bằng cách:

- Sửa `firstNonEmpty` trong mapper để bỏ qua marker `"Không có dữ liệu"` khi chọn khóa kỹ thuật.
- Thêm test `uses stable fallback keys when identifier fields are missing`.
- Tạo lại preview `all`.
- Drop database lại lần nữa.
- Setup database lại.
- Import `all` thành công.

## Lệnh đã chạy

- `npm test`
- `node --check src/db/dropDatabase.js`
- `node --check src/db/importProcurementPreviewGroup.js`
- `node --check src/db/procurementPreviewMapper.js`
- `npm run db:preview:procurement -- all`
- `npm run db:drop`
- `npm run db:setup`
- `npm run db:import:procurement-preview -- all`

## Log runtime cuối cùng

- Preview all:
  - `src/data/log/db-preview-procurement-2026-06-04T03-16-50-521Z.log`
- Drop database cuối cùng:
  - `src/data/log/db-drop-2026-06-04T03-17-55-890Z.log`
- Setup database cuối cùng:
  - `src/data/log/db-setup-2026-06-04T03-19-15-830Z.log`
- Import all:
  - `src/data/log/db-import-procurement-preview-2026-06-04T03-19-45-036Z.log`

## Kết quả chạy

- `npm test`: pass `27/27`.
- Preview all:
  - Thời gian: `52.859s`.
- Drop database cuối cùng:
  - Database: `WareHouseV2`
  - Thời gian: `0.557s`.
- Setup database cuối cùng:
  - Database: `WareHouseV2`
  - Schema: `dbo`
  - Thời gian: `1.386s`.
- Import all:
  - Thời gian: `127.197s`.

## Số dòng import theo nhóm

Nhóm `ttc-ldt`:

- `ThongTinGoiThau`: `8081`
- `ThongBaoMoiThau`: `8081`
- `ThongTinChung`: `8081`
- `LoThau`: `14589`
- `DiaDiem`: `9580`
- `ThongTinChaoGia`: `14765`
- `KetQuaChaoGiaTrucTuyen`: `8081`
- `ThongTinHangHoa`: `8081`

Nhóm `ttc-vk-adb`:

- `ThongTinGoiThau`: `6`
- `ThongBaoMoiThau`: `6`
- `ThongTinChung`: `6`
- `LoThau`: `7`
- `DiaDiem`: `6`
- `ThongTinChaoGia`: `7`
- `KetQuaChaoGiaTrucTuyen`: `6`
- `ThongTinHangHoa`: `6`

Nhóm `detail`:

- `ThongTinGoiThau`: `1913`
- `ThongBaoMoiThau`: `1913`
- `ThongTinChung`: `1913`
- `LoThau`: `35766`
- `DiaDiem`: `2283`
- `ThongTinChaoGia`: `35766`
- `KetQuaChaoGiaTrucTuyen`: `29495`
- `ThongTinHangHoa`: `98544`

## Tổng số dòng trong database sau import

- `ChuDauTu`: `4297`
- `BenMoiThau`: `4298`
- `NhaThau`: `18932`
- `ThongTinGoiThau`: `10000`
- `ThongBaoMoiThau`: `10000`
- `ThongTinChung`: `10000`
- `LoThau`: `50362`
- `DiaDiem`: `11869`
- `HoSoMoiThau`: `10000`
- `ThongTinCoBan`: `10000`
- `ThongTinChungKHLCNT`: `10000`
- `ThongTinDuThau`: `10000`
- `ThongTinQuyetDinhPheDuyet`: `10000`
- `KetQuaLuaChonNhaThau`: `10000`
- `KetQuaChaoGiaTrucTuyen`: `37582`
- `ThongTinChaoGia`: `50538`
- `ThongTinHangHoa`: `106631`
- `ThongTinChuYeuHopDong`: `10000`

## Kiểm tra sau import

- `ThongTinGoiThau.goi_thau_id = "Không có dữ liệu"`: `0` dòng.
- Khóa chính không còn dùng marker `"Không có dữ liệu"`.
- Có mẫu `NhaThau.TenNhaThau IS NULL`, đúng rule field tồn tại nhưng API trả `null`.
- Các bảng nghiệp vụ đã có dữ liệu đủ cả 3 nhóm trong cùng database `WareHouseV2`.

## Quyết định kiến trúc

- Lựa chọn: import `all` theo từng group tuần tự, nhưng trong cùng flow và cùng database mới.
- Lý do: mỗi preview group có identity nội bộ bắt đầu lại từ `1`; import tuần tự theo group giúp FK nội bộ của từng group map đúng.
- Đánh đổi: hiện importer vẫn insert tuần tự từng dòng, nên import all mất khoảng `2.12` phút. Nếu đưa vào production thường xuyên, nên tối ưu bằng batch/bulk insert theo từng bảng.
- Rủi ro còn lại: database hiện chứa dữ liệu nghiệp vụ mapped từ 3 nhóm preview; bảng raw detail do `db:setup` tạo vẫn rỗng nếu không chạy riêng `npm run db:import:details`.

