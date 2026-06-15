# Báo cáo task 101 - Kế hoạch bổ sung contractor-input-result vào Luồng 3 detail
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## 1. Mục tiêu

Bổ sung 2 endpoint mới để lấy JSON kết quả nhà thầu đầy đủ hơn detail hiện tại:

- Nhóm `detail` / `CGTTRG`:
  - `https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/contractor-input-result/get`
- Nhóm `ttc-ldt` và `ttc-vk-adb`:
  - `https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/expose/contractor-input-result/get?token=`

Mục tiêu dữ liệu:

- Bổ sung nguồn raw contractor-result cho bảng kết quả nhà thầu.
- Giảm tình trạng field bị `"Không có dữ liệu"` ở:
  - `NhaThau`
  - `KetQuaChaoGiaTrucTuyen`
  - `KetQuaLuaChonNhaThau`
  - Có thể hỗ trợ thêm `ThongTinHangHoa` nếu endpoint trả hàng hóa/giá hàng hóa chi tiết.

## 2. Kết luận sau khi kiểm tra code

Có thể kết hợp vào Luồng 3 `scan:gzip:details`.

Lý do:

- Luồng 3 đã có sẵn input đủ để gọi endpoint mới:
  - `id`
  - `notifyId`
  - `notifyNo`
  - `bidForm`
- Luồng 3 đã chia sẵn 3 nhóm:
  - `ttc-ldt`: `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN`
  - `ttc-vk-adb`: `KHAC`
  - `detail`: `CGTTRG`
- Luồng 3 đã có sẵn hạ tầng:
  - token runtime
  - header/cookie
  - gzip-only validation
  - retry/cooldown
  - adaptive concurrency
  - log chunk gzip theo ID
  - writer raw JSON theo group

Không nên trộn response endpoint mới vào file raw detail hiện tại ngay lập tức.

Nên lưu riêng dưới nhánh `contractor-result`, rồi mapper mới đọc cả 2 nguồn:

- `detail raw` hiện tại
- `contractor-result raw` mới

Cách này giữ ranh giới raw rõ ràng, dễ debug và không làm hỏng mapper cũ.

## 3. Sơ đồ luồng đề xuất

```text
Luồng 2: scan:gzip:bulk
  |
  v
src/data/json/02-smart-search/clean/detail-input/
  |-- ttc-ldt.json
  |-- ttc-vk-adb.json
  `-- detail.json
  |
  v
Luồng 3: scan:gzip:details
  |
  |-- 3.1 Tải detail hiện tại
  |     |-- ttc-ldt -> lcnt_tbmt_ttc_ldt?token=...
  |     |-- ttc-vk-adb -> lcnt_tbmt_ttc_vk_adb?token=...
  |     `-- detail -> online-reoffer/detail
  |
  |-- 3.2 Tải contractor-result mới
  |     |-- ttc-ldt -> expose/contractor-input-result/get?token=...
  |     |-- ttc-vk-adb -> expose/contractor-input-result/get?token=...
  |     `-- detail -> contractor-input-result/get
  |
  v
src/data/json/03-detail/
  |-- gzip/
  |-- raw/
  `-- contractor-result/
        |-- gzip/
        |     |-- ttc-ldt/*.gz
        |     |-- ttc-vk-adb/*.gz
        |     `-- detail/*.gz
        `-- raw/
              |-- ttc-ldt.json
              |-- ttc-vk-adb.json
              |-- detail.json
              `-- manifest.json
  |
  v
Luồng 5: db:preview:procurement -- all
  |
  |-- Đọc metadata smart-search
  |-- Đọc detail raw hiện tại
  |-- Đọc contractor-result raw mới
  `-- Mapper ưu tiên contractor-result cho dữ liệu nhà thầu/kết quả
  |
  v
src/data/json/05-procurement-mapped/*.json
```

## 4. Endpoint theo nhóm

### Nhóm `ttc-ldt`

BidForm:

- `CGTT`
- `CHCT`
- `DTHC`
- `DTRR`
- `TVCN`

Endpoint detail hiện tại:

- `POST /services/lcnt_tbmt_ttc_ldt?token=...`

Endpoint contractor-result mới:

- `POST /services/expose/contractor-input-result/get?token=...`

Ghi chú:

- Endpoint mới có `token`, nên dùng `buildEndpointWithRuntimeToken`.
- Dùng chung runtime token/cookie của Luồng 1.

### Nhóm `ttc-vk-adb`

BidForm:

- `KHAC`

Endpoint detail hiện tại:

- `POST /services/lcnt_tbmt_ttc_vk_adb?token=...`

Endpoint contractor-result mới:

- `POST /services/expose/contractor-input-result/get?token=...`

Ghi chú:

- Dùng cùng endpoint mới với nhóm `ttc-ldt`.
- Vì nhóm này ít record, có thể giữ concurrency thấp hoặc dùng chung limiter của Luồng 3.

### Nhóm `detail`

BidForm:

- `CGTTRG`

Endpoint detail hiện tại:

- `POST /services/online-reoffer/detail`

Endpoint contractor-result mới:

- `POST /services/contractor-input-result/get`

Ghi chú:

- Endpoint mới không có `?token=` theo URL người dùng cung cấp.
- Vẫn nên gửi header/cookie runtime.
- Cần probe thực tế để xác nhận endpoint này có cần token trong body/header hay không.

## 5. Payload dự kiến

Luồng detail hiện tại dùng payload:

```json
{
  "id": "...",
  "notifyId": "...",
  "notifyNo": "...",
  "bidForm": "..."
}
```

Kế hoạch:

- Bước probe sẽ thử payload y chang detail hiện tại trước.
- Nếu endpoint yêu cầu field khác, bổ sung builder riêng:
  - `buildContractorResultPayload(record)`
- Không dùng ad hoc payload trong module fetch.

Payload builder đề xuất:

```js
export function buildContractorResultPayload(record) {
  return {
    id: record?.id ?? null,
    notifyId: record?.notifyId ?? null,
    notifyNo: record?.notifyNo ?? null,
    bidForm: record?.bidForm ?? null
  };
}
```

## 6. Cấu trúc file/folder đề xuất

Thêm vào `OUTPUT_PATHS`:

```text
src/data/json/03-detail/contractor-result/gzip/ttc-ldt/*.gz
src/data/json/03-detail/contractor-result/gzip/ttc-vk-adb/*.gz
src/data/json/03-detail/contractor-result/gzip/detail/*.gz

src/data/json/03-detail/contractor-result/raw/ttc-ldt.json
src/data/json/03-detail/contractor-result/raw/ttc-vk-adb.json
src/data/json/03-detail/contractor-result/raw/detail.json
src/data/json/03-detail/contractor-result/raw/manifest.json
```

Lý do không để chung với `03-detail/gzip`:

- Detail hiện tại và contractor-result là 2 endpoint khác nhau.
- Nếu trùng file name theo `notifyNo`, sẽ khó biết gzip nào thuộc endpoint nào.
- Tách riêng giúp rebuild mapper dễ hơn.

## 7. Cấu hình .env đề xuất

Thêm endpoint:

```env
CONTRACTOR_RESULT_URL_DETAIL=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/contractor-input-result/get
CONTRACTOR_RESULT_URL_EXPOSE=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/expose/contractor-input-result/get?token=
```

Thêm toggle:

```env
DETAIL_CONTRACTOR_RESULT_ENABLED=true
DETAIL_CONTRACTOR_RESULT_FORCE_REFRESH=false
DETAIL_CONTRACTOR_RESULT_REQUIRED=false
```

Ý nghĩa:

- `DETAIL_CONTRACTOR_RESULT_ENABLED`: bật/tắt endpoint mới.
- `DETAIL_CONTRACTOR_RESULT_FORCE_REFRESH`: tải lại contractor-result dù file đã có.
- `DETAIL_CONTRACTOR_RESULT_REQUIRED`: nếu `false`, lỗi contractor-result không làm hỏng toàn bộ detail chính; log lỗi và vẫn giữ detail hiện tại.

Không nên tạo concurrency riêng ngay từ đầu.

Đề xuất ban đầu:

- Dùng chung `DETAIL_GROUP_PARALLELISM`.
- Dùng chung `DETAIL_CONCURRENCY_PER_GROUP`.
- Dùng chung `DETAIL_REQUEST_DELAY_MS`.
- Dùng chung retry/cooldown/adaptive để không tăng đột ngột tổng request.

Sau khi benchmark ổn mới tách riêng concurrency nếu cần.

## 8. Cách tích hợp code đề xuất

### Bước 1 - Config

Sửa `src/config/appConfig.js`:

- Thêm `CONTRACTOR_RESULT_ENDPOINT_URLS`.
- Thêm path output cho contractor-result.
- Thêm config toggle trong `SCAN_CONFIG`.

### Bước 2 - Nhóm endpoint

Sửa hoặc tạo module mới gần `detailApiGroups.js`:

```text
src/scan/contractorResultGroups.js
```

Trách nhiệm:

- Map group `ttc-ldt`, `ttc-vk-adb`, `detail` sang endpoint mới.
- Xác định endpoint nào cần token.
- Không chứa fetch logic.

### Bước 3 - Fetch helper

Tạo helper:

```text
src/scan/fetchContractorResultGzip.js
```

Hoặc nếu muốn gắn chặt vào Luồng 3:

```text
src/scan/detailContractorResultFetcher.js
```

Trách nhiệm:

- Build endpoint.
- Build payload.
- Request `Accept-Encoding: gzip`.
- Bắt buộc `content-encoding: gzip`.
- Lưu `.gz` gốc.
- Giải nén JSON raw.
- Ghi raw group JSON bằng stream writer.
- Ghi log chunk gzip.

Không đưa SQL mapping vào module này.

### Bước 4 - Orchestration trong Luồng 3

Trong `fetchDetailGzipByBidForm()`:

- Giữ nguyên tải detail hiện tại.
- Sau khi tải detail group thành công, gọi contractor-result group nếu enabled.
- Có thể chạy theo 2 cách:
  - Cách an toàn: `detail group xong -> contractor-result group chạy`.
  - Cách nhanh hơn: trong cùng worker mỗi record tải `detail` rồi tải `contractor-result`.

Khuyến nghị ban đầu:

- Chạy contractor-result sau detail group, cùng group, cùng limiter.
- Lý do: dễ debug, ít làm rối writer hiện tại, dễ rollback nếu endpoint mới bị block.

Sau khi ổn định có thể tối ưu sang trong cùng worker.

### Bước 5 - Mapper

Sửa:

```text
src/db/exportProcurementMappedPreview.js
src/db/procurementPreviewMapper.js
```

Input mới:

- `metadataRecords`
- `detailRecords`
- `contractorResultRecords`

Rule ưu tiên nguồn:

```text
contractor-result raw
-> detail raw hiện tại
-> smart-search metadata fallback
-> Không có dữ liệu/null/blank theo rule cũ
```

Các hàm cần cập nhật:

- `collectContractors`
- `collectReofferResults`
- Có thể thêm `collectContractorInputResults`

Bảng bị ảnh hưởng:

- `NhaThau`
- `KetQuaChaoGiaTrucTuyen`
- `KetQuaLuaChonNhaThau`
- Có thể `ThongTinHangHoa` nếu endpoint mới chứa bảng hàng hóa/giá chi tiết.

### Bước 6 - Test

Thêm test:

- Endpoint group mapping:
  - `ttc-ldt`, `ttc-vk-adb` -> expose endpoint.
  - `detail` -> contractor-input-result endpoint.
- Payload builder.
- Mapper ưu tiên contractor-result hơn detail cũ.
- Missing/null/blank rule vẫn giữ nguyên.
- Runtime output path mới.

## 9. Rủi ro và cách giảm rủi ro

Rủi ro 1: Endpoint mới không trả gzip.

- Cách xử lý: giữ `assertGzipResponse`.
- Nếu không gzip thì không lưu `.gz`, log lỗi và retry.
- Không tự nén response thường thành `.gz`.

Rủi ro 2: Endpoint mới yêu cầu payload khác.

- Cách xử lý: chạy probe với 1 record mỗi nhóm trước khi bật full.
- Ghi log payload shape và response shape.

Rủi ro 3: Tăng gấp đôi request Luồng 3, dễ bị chặn.

- Cách xử lý:
  - Không tăng concurrency ban đầu.
  - Dùng chung cooldown/adaptive.
  - `DETAIL_CONTRACTOR_RESULT_REQUIRED=false` để không làm hỏng detail chính.

Rủi ro 4: Mapper trộn sai record theo index.

- Cách xử lý:
  - Join theo key ổn định: `id`, `notifyId`, `notifyNo`.
  - Không chỉ dựa theo index nếu contractor-result có skip/fail.

Rủi ro 5: Bảng hiện tại không đủ cột cho dữ liệu mới.

- Cách xử lý:
  - Bước đầu chỉ map vào cột hiện có.
  - Sau khi xem raw response mới, nếu có field nghiệp vụ quan trọng thì lập plan đổi schema riêng.

## 10. Kế hoạch triển khai theo giai đoạn

### Giai đoạn 1 - Probe endpoint

Mục tiêu:

- Xác nhận payload.
- Xác nhận endpoint trả gzip.
- Xác nhận response JSON shape.
- Xác định field nào bổ sung được cho bảng kết quả nhà thầu.

Cách chạy:

- Lấy 1 record từ mỗi file:
  - `ttc-ldt.json`
  - `ttc-vk-adb.json`
  - `detail.json`
- Gọi endpoint mới tương ứng.
- Lưu thử vào thư mục probe hoặc log, chưa đưa vào import.

### Giai đoạn 2 - Thêm fetch contractor-result vào Luồng 3

Mục tiêu:

- Tải/lưu gzip + raw JSON theo 3 nhóm.
- Có log chunk gzip.
- Có manifest riêng.
- Không ảnh hưởng output detail hiện tại.

### Giai đoạn 3 - Cập nhật preview mapper

Mục tiêu:

- `db:preview:procurement -- all` đọc thêm contractor-result raw.
- Ưu tiên contractor-result cho `NhaThau`, `KetQuaChaoGiaTrucTuyen`, `KetQuaLuaChonNhaThau`.
- Giữ rule `"Không có dữ liệu"`, `null`, `""`.

### Giai đoạn 4 - Đánh giá dữ liệu

Mục tiêu:

- So sánh trước/sau:
  - Số `Không có dữ liệu` giảm bao nhiêu.
  - Số `null` giảm bao nhiêu.
  - Các bảng nào có thêm dòng/cột có giá trị.
- Ghi report đánh giá.

### Giai đoạn 5 - Import DB

Mục tiêu:

- Chỉ import sau khi clean JSON đã đúng.
- Nếu thêm cột mới thì cập nhật schema trước.
- Nếu chỉ dùng cột hiện có thì import như hiện tại.

## 11. Kết luận

Nên kết hợp 2 endpoint mới vào Luồng 3, nhưng theo dạng nhánh phụ `contractor-result`, không trộn trực tiếp vào raw detail cũ.

Thiết kế đề xuất:

- Luồng 3 tải detail hiện tại như cũ.
- Luồng 3 tải thêm contractor-result theo cùng 3 nhóm.
- Lưu riêng `03-detail/contractor-result/gzip` và `03-detail/contractor-result/raw`.
- Luồng 5 đọc thêm nguồn mới và ưu tiên nó khi map kết quả nhà thầu.

Cách này vừa bổ sung dữ liệu đầy đủ hơn, vừa giữ hệ thống dễ debug và không phá output hiện tại.

## 12. Kiểm tra đã thực hiện

- Đã kiểm tra `src/scan/fetchDetailGzip.js`.
- Đã kiểm tra `src/scan/detailApiGroups.js`.
- Đã kiểm tra `src/db/procurementPreviewMapper.js`.
- Đã kiểm tra `src/db/procurementFieldMapping.js`.
- Đã kiểm tra schema các bảng `NhaThau`, `KetQuaChaoGiaTrucTuyen`, `KetQuaLuaChonNhaThau`.
- Chưa gọi live 2 endpoint mới trong task này.
- Chưa thay đổi code chức năng.
