# Cập nhật DB theo preview ttc-vk-adb mới
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Cập nhật lại database `WareHouseV2` theo file `src/data/json/procurement-mapped/ttc-vk-adb.json` mới.
- Đảm bảo 4 bảng không có dữ liệu nguồn vẫn có dòng placeholder và khóa nối trong DB.

## Thao tác đã chạy

- Chạy test trước khi cập nhật:

```powershell
npm test
node --check src/db/procurementPreviewMapper.js
node --check src/db/importProcurementPreviewGroup.js
```

- Reset lại các bảng nghiệp vụ:

```powershell
npm run db:reset:procurement-schema
```

- Import lại preview:

```powershell
npm run db:import:procurement-preview
```

## Log

- Reset schema: `src/data/log/db-reset-procurement-schema-2026-06-03T13-44-13-398Z.log`.
- Import preview: `src/data/log/db-import-procurement-preview-2026-06-03T13-47-24-550Z.log`.

## Kết quả insert

- `ChuDauTu`: 1.
- `BenMoiThau`: 1.
- `NhaThau`: 6.
- `ThongTinGoiThau`: 6.
- `ThongBaoMoiThau`: 6.
- `ThongTinChung`: 6.
- `ThongTinCoBan`: 6.
- `ThongTinChungKHLCNT`: 6.
- `ThongTinDuThau`: 6.
- `ThongTinQuyetDinhPheDuyet`: 6.
- `KetQuaLuaChonNhaThau`: 6.
- `KetQuaChaoGiaTrucTuyen`: 6.
- `LoThau`: 7.
- `ThongTinChaoGia`: 7.
- `DiaDiem`: 6.
- `HoSoMoiThau`: 6.
- `ThongTinHangHoa`: 6.
- `ThongTinChuYeuHopDong`: 6.

## Kiểm tra quan hệ

- `ThongTinGoiThau.nha_thau_id` nối được sang `NhaThau.nha_thau_id`.
- `KetQuaChaoGiaTrucTuyen.goi_thau_id` nối được sang `ThongTinGoiThau.goi_thau_id`.
- `ThongTinHangHoa.tt_chung_id` nối được sang `ThongTinChung.tt_chung_id`.
- `ThongTinChuYeuHopDong.goi_thau_id` nối được sang `ThongTinGoiThau.goi_thau_id`.

## Ghi chú

- Trong JSON preview, cột không có dữ liệu nguồn hiển thị `"Không có"`.
- Khi import vào SQL Server, `"Không có"` và `""` được chuẩn hóa thành SQL `NULL`.
- Vì vậy trong DB sẽ thấy các dòng placeholder có khóa nối, còn cột nghiệp vụ chưa có dữ liệu là `NULL`.

## Kiểm tra

- `npm test`: 23 test pass.
- Query count sau import khớp với số dòng insert.
