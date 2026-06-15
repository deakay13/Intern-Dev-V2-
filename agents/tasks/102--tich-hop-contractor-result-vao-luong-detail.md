# Báo cáo task 102 - Tích hợp contractor-result vào Luồng 3 detail
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Bổ sung 2 endpoint contractor-result mới vào Luồng 3 để lấy JSON kết quả nhà thầu đầy đủ hơn.
- Giữ luồng detail hiện tại không bị thay đổi output cũ.
- Lưu contractor-result gzip/raw riêng để dễ kiểm tra.
- Mapper ưu tiên contractor-result cho các bảng kết quả nhà thầu, nhưng không làm sai dữ liệu thông tin gói thầu.

## Endpoint đã cấu hình

- Nhóm `ttc-ldt` và `ttc-vk-adb`:
  - `CONTRACTOR_RESULT_URL_EXPOSE`
  - Mặc định: `https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/expose/contractor-input-result/get?token=`
- Nhóm `detail`:
  - `CONTRACTOR_RESULT_URL_DETAIL`
  - Mặc định: `https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/contractor-input-result/get`

## Thay đổi đã thực hiện

- Thêm config endpoint/path/toggle trong `src/config/appConfig.js`.
- Cập nhật `.env`:
  - `DETAIL_CONTRACTOR_RESULT_ENABLED=true`
  - `DETAIL_CONTRACTOR_RESULT_FORCE_REFRESH=false`
  - `DETAIL_CONTRACTOR_RESULT_REQUIRED=false`
  - `CONTRACTOR_RESULT_URL_EXPOSE=...`
  - `CONTRACTOR_RESULT_URL_DETAIL=...`
- Thêm `buildEndpointWithRuntimeToken` vào `src/scan/gzipSupport.js` để dùng chung.
- Thêm module `src/scan/detailContractorResultFetcher.js`.
- Gắn module mới vào `src/scan/fetchDetailGzip.js`.
- Cập nhật `src/db/exportProcurementMappedPreview.js` để đọc thêm raw contractor-result nếu có.
- Cập nhật `src/db/procurementPreviewMapper.js` để ưu tiên contractor-result cho:
  - `NhaThau`
  - `KetQuaChaoGiaTrucTuyen`
  - `KetQuaLuaChonNhaThau`
- Cập nhật README mô tả luồng, endpoint, folder output và biến cấu hình.

## Folder output mới

```text
src/data/json/03-detail/contractor-result/gzip/ttc-ldt/*.gz
src/data/json/03-detail/contractor-result/gzip/ttc-vk-adb/*.gz
src/data/json/03-detail/contractor-result/gzip/detail/*.gz

src/data/json/03-detail/contractor-result/raw/ttc-ldt.json
src/data/json/03-detail/contractor-result/raw/ttc-vk-adb.json
src/data/json/03-detail/contractor-result/raw/detail.json
src/data/json/03-detail/contractor-result/raw/manifest.json
```

## Luồng sau khi cập nhật

```text
scan:gzip:details
  |
  |-- 3.1 Tải detail hiện tại theo 3 nhóm
  |     |-- ttc-ldt
  |     |-- ttc-vk-adb
  |     `-- detail
  |
  `-- 3.2 Nếu DETAIL_CONTRACTOR_RESULT_ENABLED=true
        |-- tải contractor-result ttc-ldt
        |-- tải contractor-result ttc-vk-adb
        `-- tải contractor-result detail
```

Hiện triển khai theo hướng an toàn:

- 3.1 chạy xong rồi 3.2 chạy.
- Trong từng bước vẫn chạy song song theo group và request concurrency hiện có.
- Contractor-result dùng chung retry/cooldown/adaptive với detail.

## Quy tắc dữ liệu

- `.gz` chỉ được lưu nếu server trả `content-encoding: gzip`.
- Nếu endpoint trả HTML block, JSON thường hoặc không gzip, hệ thống retry và không tự nén thành gzip giả.
- Nếu `DETAIL_CONTRACTOR_RESULT_REQUIRED=false`, lỗi contractor-result sau retry sẽ được ghi vào raw/manifest nhưng không làm hỏng detail chính.
- Mapper chỉ ưu tiên contractor-result ở bảng kết quả/nhà thầu.
- `ThongTinGoiThau.GiaGT` vẫn lấy theo detail/smart-search cũ, không bị `bidPrice` của nhà thầu lấn sang.

## Test đã thêm/cập nhật

- Test output path mới.
- Test mapping bidForm/group sang endpoint contractor-result:
  - `ttc-ldt` -> `expose`
  - `ttc-vk-adb` -> `expose`
  - `detail` -> `detail`
- Test payload contractor-result.
- Test mapper ưu tiên contractor-result cho bảng kết quả nhưng không làm sai bảng gói thầu.

## Kiểm tra

- Đã chạy syntax check:
  - `node --check src/scan/detailContractorResultFetcher.js`
  - `node --check src/scan/fetchDetailGzip.js`
  - `node --check src/db/procurementPreviewMapper.js`
  - `node --check src/db/exportProcurementMappedPreview.js`
- Đã chạy `npm test`.
- Kết quả: 47 test pass, 0 fail.

## Rủi ro còn lại

- Chưa gọi live 2 endpoint mới trong task này, nên payload thực tế vẫn cần xác nhận bằng lần chạy thật.
- Nếu endpoint mới yêu cầu payload khác `{ id, notifyId, notifyNo, bidForm }`, cần cập nhật `buildContractorResultPayload`.
- Vì `.env` đã bật `DETAIL_CONTRACTOR_RESULT_ENABLED=true`, lần chạy `npm run scan:gzip:details` tiếp theo sẽ gọi thêm endpoint mới sau khi tải detail hiện tại.
- Nếu web chặn endpoint mới, do `DETAIL_CONTRACTOR_RESULT_REQUIRED=false`, luồng vẫn giữ được detail chính nhưng raw contractor-result sẽ có dòng lỗi.
