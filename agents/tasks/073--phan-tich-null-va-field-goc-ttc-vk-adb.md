# Phân tích null và field gốc của ttc-vk-adb
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Kiểm tra `src/data/json/procurement-mapped/ttc-vk-adb.json`.
- Đối chiếu với response gốc:
  - `src/data/json/detail/extracted/ttc-vk-adb.json`.
  - `src/data/json/by-bidform/ttc-vk-adb.json`.
- Phân biệt field có trong response nhưng giá trị null và field không tồn tại trong response.

## Kết quả chính

- Group `ttc-vk-adb` có 6 metadata, 6 detail, map 6 record.
- Các bảng không có dòng trong file mapped:
  - `NhaThau`.
  - `KetQuaChaoGiaTrucTuyen`.
  - `ThongTinHangHoa`.
  - `ThongTinChuYeuHopDong`.

## Field có trong response gốc nhưng giá trị null

- `ThongTinGoiThau.ChiTietNguonVon`
  - Source: `capitalDetail`.
  - Có trong `bidoNotifyContractorP.capitalDetail` và `bidpPlanDetail.capitalDetail`.
  - Giá trị null toàn bộ.
- `ThongTinGoiThau.GiaDuToanGT`
  - Source: `bidEstimatePrice`.
  - Có trong `bidoNotifyContractorP.bidEstimatePrice` và `bidpPlanDetail.bidEstimatePrice`.
  - Giá trị null toàn bộ.
- `ThongTinDuThau.SoTienBaoDam`
  - Source chính `guaranteeValue` không có.
  - Source thay thế `bidGuaranteeValue` có trong response nhưng null toàn bộ.
- `ThongTinDuThau.HinhThucBaoDam`
  - Source chính `guaranteeForm` không có.
  - Source thay thế `bidGuaranteeForm` có trong response nhưng null toàn bộ.
- `DiaDiem.TenPhuongXa`
  - Source: `wardName`.
  - Có trong `lsBidpBidLocationDTO[].wardName`.
  - Giá trị null toàn bộ.

## Field không tồn tại trong response gốc

- `ThongTinGoiThau.DonViGiaDuToanGT`
  - Source: `bidEstimatePriceUnit`.
  - Không có trong response gốc.
- `ThongTinGoiThau.GiaGTDD`
  - Source: `investTotal`.
  - Không có trong response gốc.
- `ThongTinGoiThau.DonViGiaGTDD`
  - Source: `investTotalUnit`.
  - Không có trong response gốc.
- `KetQuaLuaChonNhaThau.TrangThaiPD`
  - Source: `approvalStatus`.
  - Không có trong response gốc.
- `KetQuaLuaChonNhaThau.DonGiaTrungThau`
  - Source: `unitPrice`.
  - Không có trong response gốc.
- `KetQuaLuaChonNhaThau.ThanhTien`
  - Source: `totalPrice`.
  - Không có trong response gốc.
- `ThongTinChaoGia.ThoiDiemBDCG`
  - Source: `reofferOpenDate`.
  - Không có trong response gốc.
- `ThongTinChaoGia.ThoiDiemKTCG`
  - Source: `reofferCloseDate`.
  - Không có trong response gốc.
- `ThongTinChaoGia.GiaTranVND`
  - Source: `priceInit`.
  - Không có trong response gốc.
- `ThongTinChaoGia.BuocGiaVND`
  - Source: `priceStep`.
  - Không có trong response gốc.
- `HoSoMoiThau.Phan2YeuCauKyThuat`
  - Source: `chapterCode`.
  - Không có trong response gốc.
- `HoSoMoiThau.MauDuLieu`
  - Source: `formCode`.
  - Không có trong response gốc.
- `HoSoMoiThau.FileTaiLieu`
  - Source: `formValue`.
  - Không có trong response gốc.

## Field khóa/FK null do mapper sinh

- `ThongTinGoiThau.nha_thau_id`
  - Không phải field từ response gốc.
  - Đây là FK do mapper tạo để nối sang `NhaThau`.
  - Nhóm `ttc-vk-adb` không có `contractorCode` hoặc `contractorName`, nên không tạo được dòng `NhaThau`, dẫn tới `nha_thau_id = null`.

## Field viết tắt/alias có trong response

- `ThongTinChungKHLCNT.TenDuAn`
  - Mapping: `projectName/pName -> TenDuAn`.
  - `projectName` không có trong response gốc.
  - `pName` có trong `bidoNotifyContractorP.pName` và có giá trị đủ 6/6.
  - `pName` hiểu là project name/tên dự án.
- `ThongTinGoiThau.LoaiHopDong`
  - Mapping: `contractType/ctype -> LoaiHopDong`.
  - `contractType` không có trong response gốc.
  - `ctype` có trong `bidpPlanDetail.ctype` và có giá trị đủ 6/6.
  - `ctype` hiểu là contract type/loại hợp đồng.
- `ThongTinGoiThau.ThoiGianThucHienGT`
  - Mapping: `contractPeriod/cperiod -> ThoiGianThucHienGT`.
  - `contractPeriod` không có trong response gốc.
  - `cperiod` có trong `bidpPlanDetail.cperiod` và `bidoNotifyContractorP.lotDTOList[].cperiod`.
  - `cperiod` hiểu là contract period/thời gian thực hiện.
- `ThongTinGoiThau.DonViThoiGianThucHienGT`
  - Mapping: `contractPeriodUnit/cperiodUnit -> DonViThoiGianThucHienGT`.
  - `contractPeriodUnit` không có trong response gốc.
  - `cperiodUnit` có trong `bidpPlanDetail.cperiodUnit` và `bidoNotifyContractorP.lotDTOList[].cperiodUnit`.
  - `cperiodUnit` hiểu là contract period unit/đơn vị thời gian thực hiện.

## Kiểm tra

- Đã chạy script đối chiếu trực tiếp giữa mapped JSON và response gốc.
- Không thay đổi code runtime trong task này.
