# Import nhóm detail vào database nghiệp vụ
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Làm tiếp nhóm `detail` tương tự nhóm `ttc-vk-adb`.
- Xuất file preview mapped theo bảng nghiệp vụ.
- Reset bảng nghiệp vụ trong `WareHouseV2`.
- Import nhóm `detail` vào SQL Server.
- Đảm bảo dữ liệu text dài không bị cắt và marker `"Không có dữ liệu"` vẫn được giữ đúng ở cột chữ.

## Thay đổi đã thực hiện

- Cập nhật `src/db/procurementSchema.js`:
  - Nới các cột text dài sang `NVARCHAR(MAX)`:
    - `ThongTinGoiThau.TenGoiThau`
    - `ThongTinChungKHLCNT.TenKHLCNT`
    - `ThongTinChungKHLCNT.TenDuAn`
    - `LoThau.TenPhan`
    - `ThongTinHangHoa.KyMaHieu`
    - `ThongTinHangHoa.NhanHieu`
    - `ThongTinHangHoa.NamSanXuat`
    - `ThongTinHangHoa.XuatXu`
    - `ThongTinHangHoa.HangSanXuat`
    - `ThongTinHangHoa.ThoiGianGiaoHangSomNhat`
    - `ThongTinHangHoa.ThoiGianGiaoHangMuonNhat`

- Cập nhật `src/db/importProcurementPreviewGroup.js`:
  - Không còn normalize `ThoiGianGiaoHangSomNhat` và `ThoiGianGiaoHangMuonNhat` thành `Date`.
  - Hai cột này được import như text vì response thực tế có thể là câu mô tả giao hàng dài, không phải ngày chuẩn.

- Cập nhật `test/procurementSchema.test.js`:
  - Test lại các cột text dài dùng `NVARCHAR(MAX)`.

- Cập nhật `README.md`:
  - Ghi chú quy ước text dài và hai cột thời gian giao hàng của nhóm `detail`.

## Sự cố đã phát hiện

Lần import đầu tiên bị dừng ở:

- Bảng: `ThongTinGoiThau`
- Cột: `TenGoiThau`
- Lỗi: `String or binary data would be truncated`

Nguyên nhân: dữ liệu nhóm `detail` có `TenGoiThau` dài tối đa `507` ký tự, vượt `NVARCHAR(500)`. Sau khi rà max length trong `detail.json`, một số cột khác cũng dài hơn cấu hình cũ, ví dụ:

- `HoSoMoiThau.FileTaiLieu`: `240805`
- `ThongTinHangHoa.YeuCauKhac`: `4860`
- `ThongTinHangHoa.ThongSoKyThuat`: `3995`
- `ThongTinHangHoa.KyMaHieu`: `1356`
- `ThongTinHangHoa.TenHangHoa`: `1222`
- `LoThau.TenPhan`: `1000`
- `ThongTinHangHoa.NamSanXuat`: `671`
- `ThongTinGoiThau.TenGoiThau`: `507`
- `ThongTinChungKHLCNT.TenKHLCNT`: `506`

## Lệnh đã chạy

- `npm run db:preview:procurement -- detail`
- `npm test`
- `node --check src/db/procurementSchema.js`
- `node --check src/db/importProcurementPreviewGroup.js`
- `npm run db:reset:procurement-schema`
- `npm run db:import:procurement-preview -- detail`

## Log runtime

- Preview nhóm `detail`:
  - `src/data/log/db-preview-procurement-2026-06-04T01-58-21-020Z.log`
- Reset schema cuối cùng:
  - `src/data/log/db-reset-procurement-schema-2026-06-04T02-03-16-326Z.log`
- Import nhóm `detail`:
  - `src/data/log/db-import-procurement-preview-2026-06-04T02-04-08-080Z.log`

## Kết quả kiểm tra

- `npm test`: pass `23/23`.
- Preview nhóm `detail`:
  - Metadata: `1913`
  - Detail: `1913`
  - Records mapped: `1913`
  - Thời gian preview: `48.491s`
- Reset schema cuối cùng:
  - Database: `WareHouseV2`
  - Schema: `dbo`
  - Thời gian: `1.283s`
- Import nhóm `detail`:
  - Thời gian: `80.361s`

Số dòng sau import:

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

Kiểm tra max length trong DB sau import:

- `ThongTinGoiThau.TenGoiThau`: `507`
- `ThongTinChungKHLCNT.TenKHLCNT`: `506`
- `ThongTinChungKHLCNT.TenDuAn`: `497`
- `LoThau.TenPhan`: `1000`
- `ThongTinHangHoa.TenHangHoa`: `1222`
- `ThongTinHangHoa.KyMaHieu`: `1356`
- `ThongTinHangHoa.NamSanXuat`: `671`
- `ThongTinHangHoa.ThoiGianGiaoHangSomNhat`: `351`
- `ThongTinHangHoa.YeuCauKhac`: `4860`

Mẫu kiểm tra trực tiếp:

- `ThongTinGoiThau.TenGoiThau` dài `507` ký tự đã lưu được.
- `ThongTinHangHoa.KyMaHieu` dài `1356` ký tự đã lưu được.
- `ThongTinHangHoa.ThoiGianGiaoHangSomNhat` dài `351` ký tự đã lưu được dưới dạng text.

## Quyết định kiến trúc

- Lựa chọn: dùng `NVARCHAR(MAX)` cho các cột mô tả/tên có độ dài không ổn định trong nhóm `detail`.
- Lý do: đây là dữ liệu cào từ API, độ dài field không ổn định và nhóm `detail` có nhiều trường dạng mô tả dài.
- Đánh đổi: `NVARCHAR(MAX)` tốn dung lượng hơn và không tối ưu cho index; các cột này hiện không dùng làm khóa hoặc điều kiện join nên chấp nhận được.
- Rủi ro còn lại: importer hiện insert tuần tự từng dòng để giữ identity mapping, nên nhóm `detail` import được nhưng chưa tối ưu tốc độ. Nếu import full nhiều nhóm vào production, nên làm batch/bulk insert theo bảng cha-con.

