# Kế hoạch bổ sung 2 endpoint HSMT thành Luồng 5
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

Lập kế hoạch lấy gzip thật từ 2 endpoint HSMT của cổng Mua Sắm Công và đặt thành `Luồng 5` chính thức. Các luồng hiện tại phía sau sẽ được đẩy số lên thêm 1: luồng map preview nghiệp vụ hiện tại từ `Luồng 5` thành `Luồng 6`, setup database thành `Luồng 7`, import database thành `Luồng 8`.

Luồng 5 mới chỉ tải gzip, giải nén và tạo file raw/clean HSMT; không trộn logic SQL vào tầng scan.

Endpoint cần bổ sung:

- Nhóm `detail`: `https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmcgtt_hsmt`
- Nhóm `ttc-vk-adb` và `ttc-ldt`: `https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_hsmt?token=`

## Hiện trạng liên quan

- Luồng hiện tại đã có bước tải smart-search, chia `detail-input`, tải detail gzip cho 3 nhóm, rồi map preview nghiệp vụ ở luồng 5 cũ.
- Repo đã có luồng hồ sơ/hợp đồng tại `src/scan/fetchHoSoGzip.js`, `src/scan/extractHoSoGzip.js` và cấu hình `CONTRACT_PO_ENDPOINT_URLS`.
- Helper `requestGzipToFile` trong `src/scan/gzipSupport.js` đã yêu cầu response gzip thật qua `content-encoding: gzip`, nên có thể tái sử dụng để tránh tạo thêm logic HTTP/gzip trùng lặp.
- Luồng 5 mới sẽ dùng lại token runtime được tạo ở `Luồng 1` và đang được các luồng gzip sau đó đọc qua `readOrCreateRuntimeToken`. Không tạo cơ chế lấy token riêng.
- Nhóm detail API hiện được định nghĩa ở `src/scan/detailApiGroups.js`:
  - `ttc-ldt`: `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN`
  - `ttc-vk-adb`: `KHAC`
  - `detail`: `CGTTRG`

## Quyết định kiến trúc

Chọn phương án thêm một nhánh scan HSMT riêng trong tầng `src/scan`, đánh số là `Luồng 5`, chạy sau luồng hồ sơ/hợp đồng hiện có và trước luồng map preview nghiệp vụ mới.

Lý do:

- 2 endpoint HSMT là tương tác source-system, nên thuộc tầng scan/detail extraction.
- Luồng map nghiệp vụ mới là `Luồng 6`; không nên để mapper tự gọi HTTP.
- Có thể tái sử dụng token, headers, retry, cooldown, skip/resume và kiểm tra gzip thật từ `gzipSupport`.
- Output HSMT tách riêng giúp mapper đọc thêm dữ liệu khi cần mà không phá shape của 3 file detail hiện tại.

Đánh đổi:

- Thêm một bước runtime trước mapper làm pipeline dài hơn.
- Cần probe payload thật vì 2 endpoint HSMT có thể yêu cầu field khác nhau giữa `detail` và `ttc-*`.
- Nếu response không gzip, luồng sẽ ghi lỗi/manifest thay vì tự nén JSON thành `.gz`.

Rủi ro còn lại:

- Chưa xác nhận payload bắt buộc của endpoint `lcnt_tbmcgtt_hsmt` và `lcnt_tbmt_hsmt`.
- Endpoint có thể trả HTML/block khi token/header hết hạn hoặc request quá nhanh.
- Dữ liệu HSMT có thể có shape khác nhau theo nhóm, cần normalize thận trọng trước khi mapper dùng.

## Thiết kế nhóm endpoint

Tạo registry HSMT, không hard-code rải rác trong orchestration:

```js
const HSMT_ENDPOINT_GROUPS = {
  detail: {
    label: "detail",
    endpointKey: "tbmcgttHsmt",
    sourceFile: "detail.json"
  },
  ttcLdt: {
    label: "ttc-ldt",
    endpointKey: "tbmtHsmt",
    sourceFile: "ttc-ldt.json"
  },
  ttcVkAdb: {
    label: "ttc-vk-adb",
    endpointKey: "tbmtHsmt",
    sourceFile: "ttc-vk-adb.json"
  }
};
```

Endpoint config đề xuất trong `src/config/appConfig.js`:

```js
export const HSMT_ENDPOINT_URLS = {
  tbmcgttHsmt:
    process.env.HSMT_URL_TBMCGTT ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/lcnt_tbmcgtt_hsmt`,
  tbmtHsmt:
    process.env.HSMT_URL_TBMT ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_hsmt?token=`
};
```

## Vị trí trong luồng

Luồng đánh số mới:

```text
Luồng 1: Lấy token runtime
  npm run auth:token

Luồng 2: Scan smart-search gzip, lọc metadata và chia 3 nhóm detail-input
  npm run scan:gzip:bulk

Luồng 3: Tải detail gzip cho 3 nhóm detail hiện tại
  npm run scan:gzip:details

Luồng 4: Tải hồ sơ/hợp đồng Contract PO hiện có
  npm run scan:gzip:hoso

Luồng 5 mới: Tải HSMT gzip từ 2 endpoint mới
  npm run scan:gzip:hsmt

Luồng 6: Map preview nghiệp vụ từ raw/clean đã có
  npm run db:preview:procurement -- all

Luồng 7: Setup database/schema nếu thiếu
  npm run db:setup

Luồng 8: Import preview nghiệp vụ vào database
  npm run db:import:procurement-preview -- all
```

Sơ đồ tổng thể từ luồng 1 trở đi:

```mermaid
flowchart TD
  A([Bắt đầu]) --> B[Luồng 1: Lấy token runtime]
  B --> C[Luồng 2: Scan smart-search gzip]
  C --> D[Chia detail-input thành detail, ttc-ldt, ttc-vk-adb]
  D --> E[Luồng 3: Tải detail gzip 3 nhóm]
  E --> F[Luồng 4: Tải Contract PO gzip]
  F --> G[Luồng 5: Tải HSMT gzip 2 endpoint]
  G --> H[2 file HSMT raw/clean chính]
  H --> I[Luồng 6: Map preview nghiệp vụ]
  I --> J[Luồng 7: Setup database/schema]
  J --> K[Luồng 8: Import preview vào database]
  K --> L([Hoàn tất])
```

Quy tắc token:

- `Luồng 1` tạo `src/data/json/01-auth/runtime-token.json`.
- `Luồng 2`, `Luồng 3`, `Luồng 4` và `Luồng 5` cùng đọc token này bằng helper runtime chung.
- Endpoint `lcnt_tbmt_hsmt?token=` phải gắn token bằng `buildEndpointWithRuntimeToken`.
- Endpoint `lcnt_tbmcgtt_hsmt` nếu probe cho thấy cũng cần token query thì vẫn dùng cùng helper, không tự nối chuỗi token trong module HSMT.

## Folder runtime đề xuất

```text
src/data/json/05-hsmt/gzip/detail/*.gz
src/data/json/05-hsmt/gzip/ttc-ldt/*.gz
src/data/json/05-hsmt/gzip/ttc-vk-adb/*.gz

src/data/json/05-hsmt/raw/tbmcgtt-hsmt.raw.json
src/data/json/05-hsmt/raw/tbmt-hsmt.raw.json

src/data/json/05-hsmt/clean/tbmcgtt-hsmt.json
src/data/json/05-hsmt/clean/tbmt-hsmt.json
src/data/json/05-hsmt/manifest.json
```

2 file tổng hợp chính theo endpoint:

```text
src/data/json/05-hsmt/clean/tbmcgtt-hsmt.json
src/data/json/05-hsmt/clean/tbmt-hsmt.json
```

Trong đó:

- `tbmcgtt-hsmt.json` chứa dữ liệu của nhóm `detail`.
- `tbmt-hsmt.json` chứa dữ liệu của 2 nhóm `ttc-ldt` và `ttc-vk-adb`, mỗi row giữ field `groupLabel` để mapper phân biệt nguồn.

Ghi chú: Vì HSMT đã là `Luồng 5`, output mapper nghiệp vụ hiện tại nên đổi từ `src/data/json/05-procurement-mapped` sang `src/data/json/06-procurement-mapped` khi triển khai đầy đủ. Nếu chưa muốn đổi runtime path ngay, cần ghi rõ alias trong README để tránh nhầm số luồng và folder.

## Module cần thêm hoặc sửa

Thêm:

- `src/scan/fetchHsmtGzip.js`: điều phối tải gzip HSMT cho 3 nhóm.
- `src/scan/hsmtPayloadBuilder.js`: build payload từ detail input/extracted hiện có.
- `test/hsmtPayloadBuilder.test.js`: kiểm thử payload và dedupe input.

Sửa:

- `src/config/appConfig.js`: thêm `HSMT_ENDPOINT_URLS`, `SCAN_CONFIG.hsmt*`, `OUTPUT_PATHS.hsmt*`.
- `package.json`: thêm script `scan:gzip:hsmt`.
- `README.md` và `LUONG_CHAY_HE_THONG.md`: cập nhật thứ tự lệnh, sơ đồ luồng và đổi số luồng phía sau.
- Mapper luồng 6 chỉ sửa sau khi có sample clean HSMT và xác định field nào bổ sung cho bảng nghiệp vụ.

## Payload cần probe

Probe tối thiểu mỗi endpoint bằng 1-3 record đại diện:

- `detail`/`CGTTRG` gọi `lcnt_tbmcgtt_hsmt`.
- `ttc-ldt` gọi `lcnt_tbmt_hsmt?token=`.
- `ttc-vk-adb` gọi `lcnt_tbmt_hsmt?token=`.

Candidate input lấy từ `src/data/json/02-smart-search/clean/filtered.json` và bổ sung field còn thiếu từ `src/data/json/03-detail/raw/*.json`:

- `notifyId`
- `notifyNo`
- `bidNo`
- `bidId`
- `id`
- `bidForm`
- `notifyVersion` hoặc version đầu trong `getVersionDTOS`/`versionDTOS`
- `notifyType`
- `packType`
- `viewType`
- `isMultiLot`
- `processApply`

Payload builder nên dùng guard clause:

- Thiếu toàn bộ khóa định danh thì skip record, ghi vào manifest.
- Có nhiều alias thì ưu tiên theo kết quả probe, không đoán cố định trước.
- Dedupe theo `group + notifyNo/bidNo/id`.

## Quy tắc tải gzip

- Gửi `Accept-Encoding: gzip`.
- Dùng `requestGzipToFile`, không tự nén response JSON thành `.gz`.
- Dùng cùng runtime token/headers mà luồng 2 đang dùng sau khi `auth:token` đã tạo file token.
- File `.gz` chỉ được ghi khi server trả gzip thật.
- Khi gặp HTML/block/non-gzip/status lỗi: ghi `failed` vào manifest với group, endpoint, key, status, content-type, preview ngắn, attempt.
- `forceRefresh=false` thì đọc gzip cũ và skip nếu giải nén được.

## Cấu hình đề xuất

```env
HSMT_URL_TBMCGTT=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmcgtt_hsmt
HSMT_URL_TBMT=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_hsmt?token=

HSMT_ENABLED_GROUPS=detail,ttc-ldt,ttc-vk-adb
HSMT_FORCE_REFRESH=false
HSMT_GROUP_PARALLELISM=1
HSMT_CONCURRENCY_PER_GROUP=2
HSMT_REQUEST_DELAY_MS=300
HSMT_MAX_ATTEMPTS=12
HSMT_COOLDOWN_EVERY_FAILURES=3
HSMT_COOLDOWN_MS=180000
```

## Các bước triển khai đề xuất

1. Probe 2 endpoint với sample thật để chốt payload và shape response.
2. Thêm config endpoint/output/concurrency trong `appConfig.js`.
3. Thêm `hsmtPayloadBuilder.js` để đọc input 3 nhóm, build request, dedupe và skip record thiếu khóa.
4. Thêm `fetchHsmtGzip.js` dùng chung `readOrCreateRuntimeToken`, `buildEndpointWithRuntimeToken`, `requestGzipToFile`, retry/cooldown và writer JSON.
5. Ghi gzip/raw/clean/manifest theo cấu trúc tương tự luồng 3 và luồng 4.
6. Thêm script `scan:gzip:hsmt`.
7. Tạo 2 file clean tổng hợp chính: `tbmcgtt-hsmt.json` và `tbmt-hsmt.json`.
8. Cập nhật tài liệu luồng chạy, đẩy map preview thành luồng 6 và các bước DB phía sau thành luồng 7/8.
9. Sau khi có sample clean ổn định, mới mở rộng mapper luồng 6 nếu cần dùng field HSMT.

## Kiểm thử cần có

- Payload builder chọn đúng endpoint theo nhóm.
- Payload builder dedupe đúng và skip record thiếu khóa định danh.
- Endpoint `tbmtHsmt` được gắn token bằng helper chung.
- Không tạo `.gz` khi response không gzip.
- `forceRefresh=false` skip gzip hợp lệ.
- Manifest đếm đúng fetched/skipped/failed/missing-key theo nhóm.
- 2 file clean tổng hợp chính giữ đúng phân nhóm endpoint.
- Mapper luồng 6 không đổi output cũ khi chưa bật dùng HSMT.

## Xác minh trong task này

- Đã đọc `package.json`, `src/config/appConfig.js`, `src/scan/fetchHoSoGzip.js`, `src/scan/contractPoSource.js`, `src/scan/detailApiGroups.js`, `src/scan/gzipSupport.js`, `src/scan/extractHoSoGzip.js` và test Contract PO hiện có.
- Chưa chạy `npm test` vì task này chỉ lập kế hoạch và chưa thay đổi code hành vi.

## File đã thay đổi

- `agents/tasks/119--ke-hoach-hsmt-endpoints-luong-5.md`
