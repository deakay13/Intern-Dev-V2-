# Áp dụng rule null/rỗng/không có dữ liệu khi insert DB
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Kiểm tra và chuẩn hóa lại rule dữ liệu khi map/import vào database nghiệp vụ:
  - Không có field trong response, kể cả sau khi thử các alias/field viết tắt, thì dùng `"Không có dữ liệu"`.
  - Field có trong response nhưng giá trị là `null` thì giữ `null` và insert thành SQL `NULL`.
  - Field có trong response nhưng giá trị là chuỗi rỗng hoặc chỉ có khoảng trắng thì giữ `""`.
- Đảm bảo rule này áp dụng cho tất cả bảng nghiệp vụ qua mapper/importer chung.
- Import lại nhóm `detail` để database `WareHouseV2` hiện tại phản ánh rule mới.

## Thay đổi đã thực hiện

- Cập nhật `src/db/procurementPreviewMapper.js`:
  - Tách rõ 3 trạng thái source:
    - `missing field` -> `"Không có dữ liệu"`.
    - `field exists + null/undefined` -> `null`.
    - `field exists + ""/" "` -> `""`.
  - Không còn gộp `null` và rỗng thành cùng một chuỗi rỗng.
  - Vẫn giữ cơ chế dò alias/field viết tắt đã khai báo trong `src/db/procurementFieldMapping.js`.

- Cập nhật `src/db/importProcurementPreviewGroup.js`:
  - Giữ `null` thành SQL `NULL`.
  - Giữ `""` ở cột text.
  - Giữ `"Không có dữ liệu"` ở cột text.
  - Cột số/ngày/bit/id vẫn chuyển giá trị thiếu/không parse được thành SQL `NULL` để không phá kiểu dữ liệu SQL Server.

- Cập nhật test:
  - `test/procurementPreviewMapper.test.js`: kiểm tra missing/null/blank là 3 trạng thái khác nhau.
  - `test/importProcurementPreviewGroup.test.js`: kiểm tra text `null` khi insert vẫn là SQL `NULL`.

- Cập nhật `README.md`:
  - Ghi lại rule mới trong phần `procurement-mapped/*.json`.

## Lệnh đã chạy

- `npm test`
- `node --check src/db/procurementPreviewMapper.js`
- `node --check src/db/importProcurementPreviewGroup.js`
- `npm run db:preview:procurement -- detail`
- `npm run db:reset:procurement-schema`
- `npm run db:import:procurement-preview -- detail`

## Log runtime

- Preview nhóm `detail` sau rule mới:
  - `src/data/log/db-preview-procurement-2026-06-04T02-50-04-141Z.log`
- Reset schema:
  - `src/data/log/db-reset-procurement-schema-2026-06-04T02-52-41-994Z.log`
- Import nhóm `detail` sau rule mới:
  - `src/data/log/db-import-procurement-preview-2026-06-04T02-53-42-070Z.log`

## Kết quả kiểm tra

- `npm test`: pass `23/23`.
- Preview nhóm `detail`:
  - Metadata: `1913`
  - Detail: `1913`
  - Records mapped: `1913`
  - Thời gian: `49.508s`
- Reset schema:
  - Database: `WareHouseV2`
  - Schema: `dbo`
  - Thời gian: `1.342s`
- Import nhóm `detail`:
  - Thời gian: `78.979s`

Số dòng import vẫn giữ nguyên:

- `ChuDauTu`: `680`
- `BenMoiThau`: `680`
- `NhaThau`: `10845`
- `ThongTinGoiThau`: `1913`
- `ThongBaoMoiThau`: `1913`
- `ThongTinChung`: `1913`
- `LoThau`: `35766`
- `DiaDiem`: `2283`
- `HoSoMoiThau`: `1913`
- `ThongTinCoBan`: `1913`
- `ThongTinChungKHLCNT`: `1913`
- `ThongTinDuThau`: `1913`
- `ThongTinQuyetDinhPheDuyet`: `1913`
- `KetQuaLuaChonNhaThau`: `1913`
- `KetQuaChaoGiaTrucTuyen`: `29495`
- `ThongTinChaoGia`: `35766`
- `ThongTinHangHoa`: `98544`
- `ThongTinChuYeuHopDong`: `1913`

## Kiểm tra lại dòng trong ảnh

Dải `NhaThau` quanh ảnh sau khi import lại:

- `nha_thau_id = 946`, `MaDinhDanh = vn0110053621`: `HAS_VALUE`
- `nha_thau_id = 947`, `MaDinhDanh = vn2601094951`: `HAS_VALUE`
- `nha_thau_id = 948`, `MaDinhDanh = PP2600201597`: `NULL`
- `nha_thau_id = 949`, `MaDinhDanh = PP2600201598`: `NULL`
- `nha_thau_id = 950`, `MaDinhDanh = PP2600201599`: `NULL`
- `nha_thau_id = 951`, `MaDinhDanh = PP2600201600`: `NULL`
- `nha_thau_id = 952`, `MaDinhDanh = PP2600201601`: `NULL`
- `nha_thau_id = 953`, `MaDinhDanh = vn0108586453`: `HAS_VALUE`

Trước đó các dòng `PP2600201597` đến `PP2600201601` là chuỗi rỗng. Sau rule mới, chúng là SQL `NULL`, đúng với response gốc vì `contractorName` tồn tại nhưng giá trị là `null`.

## Một số thống kê sau rule mới

- `NhaThau.TenNhaThau`
  - Tổng: `10845`
  - `NULL`: `8286`
  - `""`: `0`
  - `"Không có dữ liệu"`: `0`
  - Có giá trị: `2559`

- `LoThau.MaPhan`
  - Tổng: `35766`
  - `NULL`: `26250`
  - `""`: `0`
  - Có giá trị: `9516`

- `LoThau.TenPhan`
  - Tổng: `35766`
  - `NULL`: `26250`
  - `""`: `0`
  - Có giá trị: `9516`

- `ThongTinHangHoa.YeuCauKhac`
  - Tổng: `98544`
  - `NULL`: `21439`
  - `""`: `4847`
  - `"Không có dữ liệu"`: `17749`
  - Có giá trị: `54509`

- `ThongTinHangHoa.DiaDiemGiaoHang`
  - Tổng: `98544`
  - `NULL`: `23184`
  - `"Không có dữ liệu"`: `17670`
  - Có giá trị: `57690`

- `HoSoMoiThau.Phan2YeuCauKyThuat`
  - Tổng: `1913`
  - `"Không có dữ liệu"`: `1913`

- `ThongTinChuYeuHopDong.loai_hop_dong`
  - Tổng: `1913`
  - `"Không có dữ liệu"`: `1913`

## Quyết định kiến trúc

- Lựa chọn: áp dụng rule ở mapper chung trước khi import DB.
- Lý do: mọi bảng nghiệp vụ đều đi qua cùng mapper/importer, nên rule được đảm bảo nhất quán mà không phải xử lý từng bảng riêng.
- Đánh đổi: với cột số/ngày/bit/id, `"Không có dữ liệu"` không thể lưu nguyên văn nếu muốn giữ kiểu dữ liệu SQL; importer chuyển về SQL `NULL`.
- Rủi ro còn lại: nếu sau này người dùng muốn cả cột số/ngày cũng hiện chữ `"Không có dữ liệu"` trong DB, phải đổi schema các cột đó sang text hoặc tạo view/report hiển thị thay thế.

