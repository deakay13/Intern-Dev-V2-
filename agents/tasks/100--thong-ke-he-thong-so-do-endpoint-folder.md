# Báo cáo task 100 - Thống kê hệ thống, sơ đồ endpoint và cấu trúc thư mục
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## 1. Tổng quan hệ thống

Hệ thống hiện là pipeline Node.js ESM để:

- Lấy runtime token/cookie từ cổng Mua Sắm Công.
- Tải gzip từ các endpoint public procurement.
- Lưu gzip gốc do server trả về.
- Giải nén thành JSON raw.
- Làm sạch/map thành JSON nghiệp vụ clean.
- Setup database/schema nếu cần.
- Import dữ liệu clean vào SQL Server `WareHouseV2`.
- Ghi log theo từng job trong `src/data/log`.

Quy ước dữ liệu hiện tại:

- `gzip`: dữ liệu nén gốc từ server.
- `raw`: JSON sau giải nén, gần response gốc nhất có thể.
- `clean`: JSON đã chọn field, chuẩn hóa alias và sẵn sàng import DB.
- DB không còn dùng raw table cũ như `ThongTinThauDetailRaw`; raw hiện nằm trên disk.

## 2. Lệnh chạy theo thứ tự

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run scan:gzip:hoso
npm run db:preview:procurement -- all
npm run db:preview:contract-po
npm run db:setup
npm run db:import:procurement-preview -- all
npm run db:import:contract-po
```

Lệnh recovery offline cho Hồ Sơ/Contract PO nếu web bị chặn nhưng đã có `.gz`:

```powershell
npm run scan:gzip:hoso:extract
npm run db:preview:contract-po
npm run db:setup
npm run db:import:contract-po
```

## 3. Sơ đồ luồng chính

```text
Bắt đầu
  |
  v
[Luồng 1: auth:token]
  |-- GET portal page
  |-- Lấy Liferay.authToken + cookie
  v
src/data/json/01-auth/runtime-token.json
  |
  v
[Luồng 2: scan:gzip:bulk]
  |-- POST smart/search?token=...
  |-- type = es-notify-contractor
  |-- statusForNotify = CNTTT
  |-- bidCloseDate.to = now
  |-- Lưu gzip page
  |-- Giải nén page thành raw JSON
  |-- Lọc metadata + field fallback
  |-- Merge filtered.json
  |-- Chia 3 input detail theo bidForm
  v
src/data/json/02-smart-search/clean/detail-input/
  |-- ttc-ldt.json
  |-- ttc-vk-adb.json
  `-- detail.json
  |
  v
[Luồng 3: scan:gzip:details]
  |-- Chạy song song 3 nhóm detail
  |-- POST lcnt_tbmt_ttc_ldt?token=... cho CGTT/CHCT/DTHC/DTRR/TVCN
  |-- POST lcnt_tbmt_ttc_vk_adb?token=... cho KHAC
  |-- POST online-reoffer/detail cho CGTTRG
  |-- Lưu detail gzip
  |-- Giải nén thành raw JSON theo 3 nhóm
  v
src/data/json/03-detail/raw/
  |-- ttc-ldt.json
  |-- ttc-vk-adb.json
  `-- detail.json
  |
  v
[Luồng 4: scan:gzip:hoso]
  |-- POST smart/search?token=...
  |-- type = es-ct-contract
  |-- POST list-contract-for-po?token=... bằng notifyNo
  |-- POST detail-by-id-for-po?token=... bằng contract id
  |-- Lưu gzip Hồ Sơ/Contract PO
  |-- Giải nén raw + tạo clean Contract PO
  v
src/data/json/04-ho-so/
  |
  v
[Luồng 5: db:preview]
  |-- Map 03-detail raw + metadata smart-search thành procurement clean
  |-- Map 04-ho-so raw thành Contract PO clean
  v
src/data/json/05-procurement-mapped/
src/data/json/04-ho-so/detail/clean/
  |
  v
[Luồng 6: DB]
  |-- db:setup tạo DB/schema/bảng nếu thiếu
  |-- db:import:procurement-preview -- all
  |-- db:import:contract-po
  v
SQL Server WareHouseV2.dbo
  |
  v
Hoàn tất + log RESULT
```

## 4. Endpoint theo từng luồng

### Luồng 1 - Lấy token

Lệnh:

```powershell
npm run auth:token
```

Endpoint/page được gọi:

- `GET https://muasamcong.mpi.gov.vn/web/guest/contractor-selection?render=index`

Mục đích:

- Tải HTML portal.
- Tách `Liferay.authToken`.
- Lấy cookie từ `set-cookie`.
- Tạo endpoint smart-search có query `?token=...`.

Output:

- `src/data/json/01-auth/runtime-token.json`
- Log: `src/data/log/auth-token-*.log`

### Luồng 2 - Scan metadata smart-search gzip

Lệnh:

```powershell
npm run scan:gzip:bulk
```

Endpoint được gọi:

- `POST https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/smart/search?token=...`

Payload chính:

- `index`: `es-contractor-selection`
- `type`: `es-notify-contractor`
- `caseKHKQ`: `not_in ["1"]`
- `bidCloseDate.to`: `now`, được resolve thành giờ chạy job.
- `statusForNotify`: `CNTTT`
- `pageStart/pageEnd`: hiện là `0 -> 199`
- `pageSize`: hiện là `50`

Header quan trọng:

- `Accept-Encoding: gzip`
- Có token, cookie, referer, origin từ Luồng 1.

Output:

- `src/data/json/02-smart-search/gzip/page-0000.gz`
- `src/data/json/02-smart-search/raw/page-0000.json`
- `src/data/json/02-smart-search/clean/filtered.json`
- `src/data/json/02-smart-search/clean/detail-input/ttc-ldt.json`
- `src/data/json/02-smart-search/clean/detail-input/ttc-vk-adb.json`
- `src/data/json/02-smart-search/clean/detail-input/detail.json`
- Log: `src/data/log/bulk-gzip-*.log`

Nhóm detail input:

- `ttc-ldt.json`: `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN`
- `ttc-vk-adb.json`: `KHAC`
- `detail.json`: `CGTTRG`

### Luồng 3 - Tải detail gzip theo 3 nhóm

Lệnh:

```powershell
npm run scan:gzip:details
```

Input:

- `src/data/json/02-smart-search/clean/detail-input/ttc-ldt.json`
- `src/data/json/02-smart-search/clean/detail-input/ttc-vk-adb.json`
- `src/data/json/02-smart-search/clean/detail-input/detail.json`

Endpoint nhóm `ttc-ldt`:

- `POST https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_ttc_ldt?token=...`
- Dùng cho bidForm: `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN`

Endpoint nhóm `ttc-vk-adb`:

- `POST https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_ttc_vk_adb?token=...`
- Dùng cho bidForm: `KHAC`

Endpoint nhóm `detail`:

- `POST https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/online-reoffer/detail`
- Dùng cho bidForm: `CGTTRG`
- Endpoint này không có query `token` trong cấu hình hiện tại.

Payload detail:

```json
{
  "id": "...",
  "notifyId": "...",
  "notifyNo": "...",
  "bidForm": "..."
}
```

Output:

- `src/data/json/03-detail/gzip/ttc-ldt/*.gz`
- `src/data/json/03-detail/gzip/ttc-vk-adb/*.gz`
- `src/data/json/03-detail/gzip/detail/*.gz`
- `src/data/json/03-detail/raw/ttc-ldt.json`
- `src/data/json/03-detail/raw/ttc-vk-adb.json`
- `src/data/json/03-detail/raw/detail.json`
- `src/data/json/03-detail/raw/manifest.json`
- Log: `src/data/log/detail-gzip-*.log`

### Luồng 4 - Tải Hồ Sơ/Contract PO

Lệnh:

```powershell
npm run scan:gzip:hoso
```

Endpoint 4.1 - scan contract smart-search:

- `POST https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/smart/search?token=...`

Payload chính:

- `index`: `es-contractor-selection`
- `type`: `es-ct-contract`
- `matchFields`: `notifyNo`, `bidName`, `contractCode`

Endpoint 4.2 - list hồ sơ/hợp đồng theo gói:

- `POST https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/econsign/contract-info/list-contract-for-po?token=...`

Payload:

```json
{
  "notifyNo": "..."
}
```

Endpoint 4.3 - detail hồ sơ/hợp đồng:

- `POST https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/econsign/contract-info/detail-by-id-for-po?token=...`

Payload:

```json
{
  "id": "..."
}
```

Output:

- `src/data/json/04-ho-so/smart-search/gzip/*.gz`
- `src/data/json/04-ho-so/smart-search/raw/*.json`
- `src/data/json/04-ho-so/smart-search/clean/contracts.clean.json`
- `src/data/json/04-ho-so/list/gzip/*.gz`
- `src/data/json/04-ho-so/list/raw/contract-po-list.raw.json`
- `src/data/json/04-ho-so/list/clean/contract-po-list.clean.json`
- `src/data/json/04-ho-so/detail/gzip/*.gz`
- `src/data/json/04-ho-so/detail/raw/contract-po-detail.raw.json`
- `src/data/json/04-ho-so/detail/clean/contract-po-detail.clean.json`
- `src/data/json/04-ho-so/manifest.json`
- Log: `src/data/log/contract-po-gzip-*.log`

### Luồng 5 - Làm sạch/map preview

Lệnh:

```powershell
npm run db:preview:procurement -- all
npm run db:preview:contract-po
```

Không gọi endpoint web.

Input:

- Metadata từ `src/data/json/02-smart-search/clean/detail-input/*.json`
- Detail raw từ `src/data/json/03-detail/raw/*.json`
- Contract PO raw từ `src/data/json/04-ho-so/detail/raw/contract-po-detail.raw.json`

Output:

- `src/data/json/05-procurement-mapped/ttc-ldt.json`
- `src/data/json/05-procurement-mapped/ttc-vk-adb.json`
- `src/data/json/05-procurement-mapped/detail.json`
- `src/data/json/05-procurement-mapped/manifest.json`
- `src/data/json/04-ho-so/detail/clean/contract-po-detail.clean.json`
- `src/data/json/04-ho-so/detail/clean/manifest.json`

Rule dữ liệu:

- Field không tồn tại trong response và không có alias -> `"Không có dữ liệu"`.
- Field có tồn tại nhưng value là `null` -> giữ `null`.
- Field có tồn tại nhưng value là chuỗi rỗng/khoảng trắng -> `""`.
- Cột số/ngày/bit/id khi import SQL sẽ không ép `"Không có dữ liệu"`; giá trị không hợp lệ chuyển thành `NULL`.

### Luồng 6 - Setup DB và import

Lệnh:

```powershell
npm run db:setup
npm run db:import:procurement-preview -- all
npm run db:import:contract-po
```

Không gọi endpoint web.

`db:setup`:

- Kết nối SQL Server.
- Tạo database nếu thiếu theo `DB_DATABASE`.
- Tạo schema nếu thiếu theo `DB_SCHEMA`.
- Tạo/cập nhật các bảng nghiệp vụ theo `src/db/procurementSchema.js`.

`db:import:procurement-preview -- all`:

- Đọc 3 file clean procurement trong `05-procurement-mapped`.
- Insert theo thứ tự cha-con để giữ khóa chính/khóa ngoại.
- Yêu cầu bảng nghiệp vụ đang rỗng để tránh trùng dữ liệu.

`db:import:contract-po`:

- Đọc `contract-po-detail.clean.json`.
- Insert/upsert nhẹ các bảng liên quan hợp đồng:
  - `ChuDauTu`
  - `NhaThau`
  - `ThongTinGoiThau`
  - `ThongTinChuYeuHopDong`
  - `ThongTinChiTietHopDong`

## 5. Cấu trúc thư mục runtime

```text
src/data/json/
  01-auth/
    runtime-token.json

  02-smart-search/
    gzip/
      page-0000.gz
      ...
    raw/
      page-0000.json
      ...
    clean/
      filtered.json
      detail-input/
        ttc-ldt.json
        ttc-vk-adb.json
        detail.json

  03-detail/
    gzip/
      ttc-ldt/*.gz
      ttc-vk-adb/*.gz
      detail/*.gz
    raw/
      ttc-ldt.json
      ttc-vk-adb.json
      detail.json
      manifest.json

  04-ho-so/
    smart-search/
      gzip/*.gz
      raw/*.json
      clean/contracts.clean.json
    list/
      gzip/*.gz
      raw/contract-po-list.raw.json
      clean/contract-po-list.clean.json
    detail/
      gzip/*.gz
      raw/contract-po-detail.raw.json
      clean/contract-po-detail.clean.json
    manifest.json
    extract-manifest.json

  05-procurement-mapped/
    ttc-ldt.json
    ttc-vk-adb.json
    detail.json
    manifest.json

src/data/log/
  auth-token-*.log
  bulk-gzip-*.log
  detail-gzip-*.log
  contract-po-gzip-*.log
  contract-po-extract-offline-*.log
  db-preview-procurement-*.log
  db-preview-contract-po-*.log
  db-setup-*.log
  db-import-procurement-preview-*.log
  db-import-contract-po-*.log
```

Ý nghĩa từng folder:

- `01-auth`: token/cookie dùng chung cho các request.
- `02-smart-search/gzip`: gzip metadata gốc theo page.
- `02-smart-search/raw`: JSON metadata đã giải nén theo page.
- `02-smart-search/clean`: metadata đã lọc, dedupe/merge và chia input detail.
- `03-detail/gzip`: gzip detail gốc theo từng nhóm API.
- `03-detail/raw`: JSON detail đã giải nén theo từng nhóm API.
- `04-ho-so`: toàn bộ dữ liệu Hồ Sơ/Contract PO, chia thành search/list/detail.
- `05-procurement-mapped`: JSON nghiệp vụ sạch để import procurement.
- `src/data/log`: log job, tốc độ, lỗi, kết quả `RESULT`, và log chunk gzip.

## 6. Cơ chế tải gzip, retry và log

Hiện hệ thống dùng:

- `undici.Pool` để tái sử dụng kết nối theo origin.
- `Bottleneck` cho async concurrency/rate limit.
- `zlib` native Node.js để giải nén gzip.
- `assertGzipResponse` để bắt buộc response phải là gzip.

Điểm quan trọng:

- Nếu server trả `content-encoding: gzip`, hệ thống lưu đúng `response.buffer` xuống `.gz`.
- Nếu server trả HTML block, JSON thường, hoặc response không gzip, hệ thống không tự nén lại.
- Response không gzip sẽ bị đánh dấu lỗi/retry bằng `ENON_GZIP_RESPONSE`.
- Log có dòng `gzip download chunk`, gồm:
  - `totalGzipInChunk`
  - `ids`
  - `items`
  - `lines` dạng `Tong so gzip trong chunk do: ...`, `ID:... file:...gz`
- Mỗi job có dòng `RESULT success/failed` cuối log.

## 7. Cấu hình hiện tại đang đọc từ .env

Thời điểm kiểm tra: `BID_CLOSE_DATE_TO=now` được resolve thành thời điểm chạy Node.

Cấu hình tải chính:

- `PAGE_START=0`
- `PAGE_END=199`
- `PAGE_SIZE=50`
- `CONCURRENCY=10`
- `REQUEST_TIMEOUT_MS=60000`
- `RETRY_DELAY_MS=30000`
- `FORCE_REFRESH=true`
- `MERGE_MODE=incremental`
- `SCAN_EARLY_EXIT_ON_EXISTING=true`
- `ADAPTIVE_CONCURRENCY=true`

Cấu hình detail:

- `DETAIL_GROUP_PARALLELISM=3`
- `DETAIL_CONCURRENCY_PER_GROUP=3`
- `DETAIL_REQUEST_DELAY_MS=150`
- `DETAIL_MAX_ATTEMPTS=12`
- `DETAIL_COOLDOWN_MS=180000`
- `DETAIL_COOLDOWN_EVERY_FAILURES=3`

Cấu hình Contract PO:

- `CONTRACT_PO_PAGE_START=0`
- `CONTRACT_PO_PAGE_END=199`
- `CONTRACT_PO_PAGE_SIZE=50`
- `CONTRACT_PO_CONCURRENCY=3`
- `CONTRACT_PO_REQUEST_DELAY_MS=300`
- `CONTRACT_PO_MAX_ATTEMPTS=12`
- `CONTRACT_PO_COOLDOWN_MS=180000`

DB:

- Database: `WareHouseV2`
- Schema: `dbo`
- SQL Server: đọc từ `.env`
- Không ghi user/password vào báo cáo.

## 8. Bảng database hiện dùng

Schema hiện có 19 bảng nghiệp vụ:

- `BenMoiThau`
- `ChuDauTu`
- `DiaDiem`
- `HoSoMoiThau`
- `KetQuaChaoGiaTrucTuyen`
- `KetQuaLuaChonNhaThau`
- `LoThau`
- `NhaThau`
- `ThongBaoMoiThau`
- `ThongTinChaoGia`
- `ThongTinChiTietHopDong`
- `ThongTinChuYeuHopDong`
- `ThongTinChung`
- `ThongTinChungKHLCNT`
- `ThongTinCoBan`
- `ThongTinDuThau`
- `ThongTinGoiThau`
- `ThongTinHangHoa`
- `ThongTinQuyetDinhPheDuyet`

Các bảng raw SQL cũ không còn dùng và không còn tồn tại trong `WareHouseV2`:

- `ImportRun`
- `ThongTinThauDetailRaw`
- `ThongTinThauDetailRawStaging`

## 9. Đánh giá chi tiết

Điểm tốt:

- Luồng đã tách rõ `gzip/raw/clean/import`, hợp với nguyên tắc raw-vs-clean.
- Endpoint và config tập trung ở `src/config/appConfig.js`, không rải env tùy tiện.
- Scan/detail không chứa SQL mapping; mapping/import nằm trong `src/db`, đúng boundary.
- Gzip-only đã đúng: chỉ lưu gzip có sẵn từ server, không tạo `.gz` giả.
- Có resume/skip khi file gzip đã tồn tại nếu `forceRefresh=false`.
- Có retry, cooldown, adaptive concurrency để tránh chết job ngay khi bị chặn.
- Có log theo job, log kết quả cuối, log chunk gzip theo ID/file.
- Folder runtime đã có số thứ tự `01 -> 05`, dễ đọc luồng.

Điểm cần chú ý:

- `DETAIL_REQUEST_DELAY_MS=150` là cấu hình nhanh nhưng rủi ro bị block cao hơn `300ms`.
- `db:import:procurement-preview` hiện insert theo dòng và yêu cầu bảng rỗng; chưa phải bulk/staging/MERGE.
- `db:import:contract-po` có logic tìm entity trước khi insert, nhưng chưa phải bulk import.
- Luồng 2 và 3 vẫn decode JSON trên từng response buffer; với page/detail hiện ổn, nhưng nếu response lớn hơn nhiều thì streaming parse sẽ tốt hơn.
- Luồng 4 đã ưu tiên tải gzip xuống file cho response lớn hơn, hợp lý hơn cho Contract PO.
- Chưa có một lệnh orchestration duy nhất chạy toàn bộ pipeline; hiện vẫn chạy theo từng script.

Đề xuất tiếp theo:

- Khi pipeline ổn định mapping, chuyển import DB sang staging table + bulk insert + MERGE.
- Thêm script orchestration, ví dụ `npm run pipeline:all`, để chạy đúng thứ tự và tự kiểm tra precondition.
- Thêm báo cáo sau import: số dòng từng bảng, số record thiếu key, số field `"Không có dữ liệu"`, `null`, `""`.
- Nếu muốn tốc độ detail nhưng an toàn hơn, benchmark hai cấu hình:
  - Nhanh: `DETAIL_CONCURRENCY_PER_GROUP=3`, `DETAIL_REQUEST_DELAY_MS=150`
  - Ổn định hơn: `DETAIL_CONCURRENCY_PER_GROUP=3`, `DETAIL_REQUEST_DELAY_MS=300`
- Với Contract PO/PDF/Word/RAR sau này, tiếp tục ưu tiên stream gzip/binary xuống file trước, rồi clean/import sau.

## 10. Kiểm tra đã thực hiện

- Đã đọc:
  - `src/config/appConfig.js`
  - `package.json`
  - `src/auth/getRuntimeToken.js`
  - `src/scan/fetchBulkGzip.js`
  - `src/scan/fetchDetailGzip.js`
  - `src/scan/fetchHoSoGzip.js`
  - `src/scan/gzipSupport.js`
  - `src/scan/detailApiGroups.js`
  - `src/db/procurementFieldMapping.js`
  - `src/db/setupDatabase.js`
- Đã in cấu hình runtime đã che thông tin nhạy cảm.
- Không chạy live crawl và không import DB trong task này.
- Không chạy `npm test` vì task chỉ tạo báo cáo tài liệu, không thay đổi code chức năng.
