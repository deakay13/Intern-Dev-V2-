# Intern-Dev V2

Node.js ESM scraper cho dữ liệu mua sắm công. Hệ thống hiện ưu tiên tốc độ tải gzip:

- Lấy runtime token/cookie từ `muasamcong.mpi.gov.vn`.
- Tải smart-search gzip, giải nén ngay để lọc metadata và chia input detail.
- Tải detail gzip, lưu raw `.gz` và stream extracted JSON theo group ngay trong cùng job.

Runtime data, token, gzip, JSON output và log nằm trong `src/data/**` và không nên commit.

## Lệnh Chính

Chạy từ đầu:

```powershell
npm run db:setup
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run db:import:details
```

Các script hiện có:

- `npm run auth:token`: lấy runtime token, cookie và endpoint smart-search.
- `npm run scan:gzip:bulk`: tải smart-search gzip, giải nén ngay, merge `filtered.json`, chia 3 file input detail.
- `npm run scan:gzip:details`: đọc 3 file input, tải/lưu raw detail gzip và ghi luôn 3 file extracted JSON theo group.
- `npm run scan:gzip:extract`: chạy lại giải nén từ raw detail gzip đã có, chỉ dùng khi cần rebuild extracted JSON.
- `npm run db:setup`: tạo database nếu chưa có, tạo schema và các bảng SQL Server cần cho import.
- `npm run db:import:details`: bulk insert detail extracted vào staging table rồi `MERGE` vào bảng raw chính.
- `npm test`: chạy test suite bằng `node --test`.

## Luồng Dữ Liệu

```text
auth:token
-> src/data/json/auth/runtime-token.json

scan:gzip:bulk
-> src/data/json/gzip/page-xxxx.gz
-> src/data/json/filtered.json
-> src/data/json/by-bidform/ttc-ldt.json
-> src/data/json/by-bidform/ttc-vk-adb.json
-> src/data/json/by-bidform/detail.json

scan:gzip:details
-> src/data/json/detail/gzip/ttc-ldt/*.gz
-> src/data/json/detail/gzip/ttc-vk-adb/*.gz
-> src/data/json/detail/gzip/detail/*.gz
-> src/data/json/detail/extracted/ttc-ldt.json
-> src/data/json/detail/extracted/ttc-vk-adb.json
-> src/data/json/detail/extracted/detail.json
-> src/data/json/detail/extracted/manifest.json

db:setup
-> SQL Server database/schema
-> dbo.ImportRun
-> dbo.ThongTinThauDetailRaw
-> dbo.ThongTinThauDetailRawStaging
-> các bảng nghiệp vụ theo sơ đồ:
   THONG_BAO_MOI_THAU, HO_SO_MOI_THAU, THONG_TIN_CO_BAN,
   THONG_TIN_CHUNG, THONG_TIN_GOI_THAU,
   DIA_DIEM_THGT, LO_THAU, THONG_TIN_HOP_DONG,
   NHA_THAU_TRUNG_THAU, GIA_TRUNG_THAU_HANG_HOA,
   THONG_TIN_CHAO_GIA, THONG_TIN_CHI_TIET_HOP_DONG,
   CHU_DAU_TU, NHA_THAU, THONG_TIN_DU_THAU,
   THONG_TIN_QUYET_DINH_PHE_DUYET, BEN_MOI_THAU,
   TT_CHUNG_KHLCNT

db:import:details
-> bulk insert vào dbo.ThongTinThauDetailRawStaging
-> MERGE vào dbo.ThongTinThauDetailRaw
-> ghi kết quả vào dbo.ImportRun
```

Log job được ghi vào:

```text
src/data/log/*.log
```

## Đánh Giá Tổng Thể

Luồng chạy chính hiện có 5 bước:

```powershell
npm run db:setup
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run db:import:details
```

Sơ đồ chi tiết:

```text
[1. Lấy runtime token]
        |
        v
src/data/json/auth/runtime-token.json
        |
        v
[2. Bulk smart-search]
        |
        |- Gọi smart-search API
        |- Tải gzip page
        |- Lưu raw gzip page
        |- Giải nén ngay trong RAM
        |- Lọc metadata cần cho detail
        |- Merge vào filtered.json
        `- Chia thành 3 file input detail
        |
        v
src/data/json/by-bidform/
        |
        |- ttc-ldt.json
        |- ttc-vk-adb.json
        `- detail.json
        |
        v
[3. Tải detail gzip và stream extracted JSON theo 3 nhóm API]
        |
        |- Chạy song song 3 group
        |- Mỗi group chạy nhiều request detail
        |- Tải response gzip
        |- Decode JSON từ response stream
        |- Validate JSON để chắc endpoint trả đúng dữ liệu
        |- Lưu raw .gz xuống disk
        `- Ghi extracted JSON theo group qua .json.tmp
        |
        v
src/data/json/detail/gzip/
        |
        |- ttc-ldt/*.gz
        |- ttc-vk-adb/*.gz
        `- detail/*.gz
        |
        v
src/data/json/detail/extracted/
        |
        |- ttc-ldt.json
        |- ttc-vk-adb.json
        |- detail.json
        `- manifest.json
        |
        v
[4. Import SQL Server]
        |
        |- Đọc 3 file extracted theo group
        |- Đọc metadata tương ứng trong by-bidform
        |- Map thành raw detail row
        |- Bulk insert vào staging table
        |- MERGE theo recordKey vào bảng raw chính
        `- Ghi thống kê vào ImportRun
        |
        v
SQL Server
        |
        |- dbo.ThongTinThauDetailRawStaging
        |- dbo.ThongTinThauDetailRaw
        `- dbo.ImportRun
```

Kết luận vận hành:

- `auth:token` tạo token dùng chung cho bulk và detail.
- `scan:gzip:bulk` vừa tải gzip smart-search vừa giải nén ngay để tạo `filtered.json` và 3 file input detail.
- `scan:gzip:details` tải/lưu raw detail gzip và ghi extracted JSON group ngay trong cùng job.
- `scan:gzip:extract` là lệnh phụ để rebuild extracted JSON từ raw gzip khi cần, không còn là bước bắt buộc trong luồng chính.
- `db:setup` phải chạy trước import để tạo database/schema/table.
- `db:import:details` chỉ import raw detail vào SQL Server; bước lọc/chuẩn hóa dữ liệu nên chạy sau bảng raw.

## Nhóm API Detail

Bulk scan chỉ giữ các trường metadata cần để gọi detail:

- `id`
- `notifyId`
- `notifyNo`
- `bidForm`
- `status`
- `statusForNotify`

Sau đó record được chia theo `bidForm`:

- `ttc-ldt.json`: `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN`
- `ttc-vk-adb.json`: `KHAC`
- `detail.json`: `CGTTRG`

Endpoint tương ứng:

- `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN` -> `DETAIL_URL_LDT`
- `KHAC` -> `DETAIL_URL_VK_ADB`
- `CGTTRG` -> `DETAIL_URL_CGTTRG`

## Cơ Chế Gzip

Bulk smart-search:

- Gọi smart-search với `Accept-Encoding: gzip`.
- Lưu raw gzip xuống `src/data/json/gzip/*.gz`.
- Dùng luôn JSON đã giải nén từ response để merge `filtered.json`.
- Page đầu chỉ tải một lần để lấy `totalPages` và dùng lại cho merge.
- Chỉ đọc lại gzip từ disk khi page đã có sẵn từ lần chạy trước.

Detail download:

- Đọc 3 file input trong `src/data/json/by-bidform/`.
- Chạy song song theo group API.
- Mỗi request detail tải response, decode JSON trong lúc nhận body, validate JSON và lưu raw `.gz`.
- Ghi extracted JSON theo từng group bằng stream `.json.tmp`, giữ thứ tự record bằng hàng đợi nội bộ.
- File extracted chỉ rename thành `.json` khi group hoàn tất không lỗi.

Detail extract:

- Đọc gzip đã có trong `src/data/json/detail/gzip/`.
- Giải nén theo `DETAIL_EXTRACT_CHUNK_SIZE`.
- Ghi stream vào 3 file JSON theo group trong `src/data/json/detail/extracted/`.
- File group được ghi qua `.json.tmp`, chỉ rename thành `.json` khi group hoàn tất không thiếu/lỗi gzip.
- Đây là lệnh rebuild thủ công, không bắt buộc sau `scan:gzip:details`.

## Cấu Hình

Tạo `.env` từ file mẫu:

```powershell
Copy-Item .env.example .env
```

Các biến đang dùng:

```env
PORTAL_ORIGIN=https://muasamcong.mpi.gov.vn
PORTAL_PAGE_URL=https://muasamcong.mpi.gov.vn/web/guest/contractor-selection?render=index
SMART_SEARCH_URL=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/smart/search

PAGE_START=0
PAGE_END=199
PAGE_SIZE=50
CONCURRENCY=10
REQUEST_TIMEOUT_MS=60000
RETRY_DELAY_MS=30000
FORCE_REFRESH=true
MERGE_MODE=incremental
SCAN_EARLY_EXIT_ON_EXISTING=true

SEARCH_KEYWORD=
STATUS_FOR_NOTIFY=CNTTT
BID_CLOSE_DATE_TO=now

DETAIL_FORCE_REFRESH=false
DETAIL_REQUEST_DELAY_MS=300
DETAIL_GROUP_PARALLELISM=3
DETAIL_CONCURRENCY_PER_GROUP=3
DETAIL_MAX_ATTEMPTS=12
DETAIL_COOLDOWN_MS=180000
DETAIL_COOLDOWN_EVERY_FAILURES=3
DETAIL_EXTRACT_CHUNK_SIZE=500
DETAIL_ENABLED_BID_FORMS=CGTT,CHCT,DTHC,DTRR,TVCN,KHAC,CGTTRG

DETAIL_URL_LDT=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_ttc_ldt?token=
DETAIL_URL_VK_ADB=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_ttc_vk_adb?token=
DETAIL_URL_CGTTRG=https://muasamcong.mpi.gov.vn/o/egp-portal-contractor-selection-v2/services/online-reoffer/detail

DB_SERVER=localhost
DB_PORT=1433
DB_DATABASE=InternDevV2
DB_USER=
DB_PASSWORD=
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true
DB_CONNECTION_TIMEOUT_MS=30000
DB_REQUEST_TIMEOUT_MS=120000
DB_IMPORT_CHUNK_SIZE=1000
DB_SCHEMA=dbo
```

Ghi chú cấu hình:

- `BID_CLOSE_DATE_TO=now`: dùng thời điểm chạy job, không cố định ngày.
- `FORCE_REFRESH=true`: tải lại page/detail thay vì ưu tiên file gzip cũ.
- `MERGE_MODE=incremental`: prepend record mới vào `filtered.json` cũ, giữ dữ liệu cũ phía sau.
- `SCAN_EARLY_EXIT_ON_EXISTING=true`: khi chạy incremental và gặp record đã có, bulk có thể dừng sớm.
- `DETAIL_GROUP_PARALLELISM=3`: chạy cùng lúc tối đa 3 nhóm detail.
- `DETAIL_CONCURRENCY_PER_GROUP`: số request song song trong mỗi nhóm.
- `DETAIL_REQUEST_DELAY_MS`: khoảng giãn nhịp bắt đầu request trong từng nhóm, dùng qua Bottleneck `minTime`.
- `DETAIL_COOLDOWN_MS` và `DETAIL_COOLDOWN_EVERY_FAILURES`: nghỉ tạm khi gặp nhiều tín hiệu bị chặn hoặc lỗi mạng liên tiếp.
- `DETAIL_EXTRACT_CHUNK_SIZE`: số record trong mỗi chunk khi giải nén detail gzip.
- `DB_USER` và `DB_PASSWORD`: tài khoản SQL Server dùng cho `mssql`; hiện hệ thống dùng SQL authentication.
- `DB_SERVER`: có thể là host thường như `localhost` hoặc SQL Server instance như `DogKon\DOGKON`.
- `DB_DATABASE`: database sẽ được tạo bởi `npm run db:setup` nếu chưa tồn tại.
- `DB_PORT`: chỉ dùng khi `DB_SERVER` không có instance name. Nếu `DB_SERVER` có dạng `host\instance`, hệ thống dùng `instanceName` thay cho `port`.
- `DB_IMPORT_CHUNK_SIZE`: số dòng mỗi lần bulk insert vào staging table.

## SQL Server Import

Luồng import dùng `mssql` theo mô hình staging table:

```text
src/data/json/detail/extracted/*.json
        |
        v
mapper raw detail row
        |
        v
dbo.ThongTinThauDetailRawStaging
        |
        v
MERGE theo recordKey
        |
        v
dbo.ThongTinThauDetailRaw
```

Thứ tự đúng:

```powershell
npm run db:setup
npm run db:import:details
```

`db:setup` tạo:

- Database theo `DB_DATABASE` nếu chưa có.
- Schema theo `DB_SCHEMA`.
- `ThongTinThauDetailRaw`: bảng raw chính, giữ JSON detail gốc và metadata khóa.
- `ThongTinThauDetailRawStaging`: bảng staging cho bulk insert.
- `ImportRun`: bảng ghi trạng thái, số dòng đọc/stage/insert/update.
- Các bảng nghiệp vụ theo sơ đồ:
  - `THONG_BAO_MOI_THAU`
  - `HO_SO_MOI_THAU`
  - `THONG_TIN_CO_BAN`
  - `THONG_TIN_CHUNG`
  - `THONG_TIN_GOI_THAU`
  - `DIA_DIEM_THGT`
  - `LO_THAU`
  - `THONG_TIN_HOP_DONG`
  - `NHA_THAU_TRUNG_THAU`
  - `GIA_TRUNG_THAU_HANG_HOA`
  - `THONG_TIN_CHAO_GIA`
  - `THONG_TIN_CHI_TIET_HOP_DONG`
  - `CHU_DAU_TU`
  - `NHA_THAU`
  - `THONG_TIN_DU_THAU`
  - `THONG_TIN_QUYET_DINH_PHE_DUYET`
  - `BEN_MOI_THAU`
  - `TT_CHUNG_KHLCNT`

Các bảng theo sơ đồ hiện chưa tạo foreign key; quan hệ sẽ bổ sung sau. Một số bảng đầu đã được thay bằng cột nghiệp vụ đúng theo yêu cầu:

- `THONG_BAO_MOI_THAU`: `Id`, `IdTTC`, `IdHSMT`.
- `HO_SO_MOI_THAU`: `IdHSMT`, `IdTBMT`, `Phan2YeuCauKyThuat`, `MauDuLieu`, `FileTaiLieu`.
- `THONG_TIN_CHUNG`: `IdTTC`, `IdTTGT`.
- `THONG_TIN_CO_BAN`: `IdTTCB`, `MaTbmt`, `NgayDangTaiThau`, `idTTCKHLCNT`.

Các bảng nghiệp vụ còn lại vẫn là skeleton và sẽ được thay cột dần khi chốt mapping từ JSON.

`db:import:details`:

- Đọc `src/data/json/detail/extracted/ttc-ldt.json`, `ttc-vk-adb.json`, `detail.json`.
- Đọc metadata tương ứng trong `src/data/json/by-bidform/`.
- Bulk insert theo chunk vào staging.
- `MERGE` vào bảng raw chính theo `recordKey`.
- Không làm sạch/lọc nghiệp vụ ở bước này; lọc dữ liệu nên chạy sau khi raw đã nằm trong SQL Server.

## Cấu Trúc Module

- `src/config/appConfig.js`: đọc và chuẩn hóa env, khai báo path runtime.
- `src/auth/getRuntimeToken.js`: lấy token/cookie từ trang portal.
- `src/scan/fetchBulkGzip.js`: orchestration bulk smart-search, merge metadata và chia input detail.
- `src/scan/fetchDetailGzip.js`: orchestration tải detail gzip, retry/cooldown và lưu raw `.gz`.
- `src/scan/extractDetailGzip.js`: giải nén detail gzip sau khi tải xong và ghi JSON group.
- `src/scan/detailApiGroups.js`: mapping `bidForm` sang group API/detail file.
- `src/scan/gzipSupport.js`: helper dùng chung cho HTTP `undici.Pool`, gzip decode, retry delay, concurrency và ghi file atomic.
- `src/db/setupDatabase.js`: tạo SQL Server database/schema/table.
- `src/db/importDetailRecords.js`: import detail extracted vào SQL Server bằng bulk insert và MERGE.
- `src/db/detailRowMapper.js`: mapper thuần từ metadata/detail JSON sang raw SQL row.
- `src/db/detailSchema.js`: khai báo SQL schema và câu MERGE.
- `src/db/procurementSchema.js`: khai báo bảng nghiệp vụ theo sơ đồ, chưa tạo foreign key.
- `src/db/sqlServerPool.js`: cấu hình và tạo connection pool `mssql`.
- `src/logging/jobLogFile.js`: ghi log runtime theo job.
- `test/mergeIncrementalRecords.test.js`: test merge, grouping, endpoint token và payload detail.

## Nguyên Tắc Thiết Kế

- Config chỉ đọc ở `src/config/appConfig.js`.
- HTTP/gzip/concurrency dùng helper chung trong `gzipSupport.js`.
- Mapping `bidForm` tập trung ở `detailApiGroups.js`.
- Bulk scan chỉ xử lý metadata search, không biết các bước lưu trữ ngoài raw file.
- Detail download xử lý endpoint detail, raw gzip output và extracted JSON group trong cùng job.
- Detail extract là lệnh rebuild từ raw gzip, tách khỏi luồng chính.
- DB import chỉ nhận JSON đã extract và ghi raw vào SQL Server; không gọi API, không giải nén gzip.
- Mapping SQL tách riêng trong mapper/schema để bước lọc dữ liệu sau này không làm bẩn scan module.
- Runtime artifacts nằm trong `src/data/**`, không trộn vào source code.

## Dọn Runtime Data

Nếu muốn chạy lại từ đầu, có thể xóa dữ liệu runtime dưới:

```text
src/data/json/
```

Sau khi xóa, chạy lại:

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run db:import:details
```

## Kiểm Chứng

Trước khi báo hoàn tất hoặc trước khi chạy dữ liệu lớn:

```powershell
node --check src/scan/fetchBulkGzip.js
node --check src/scan/fetchDetailGzip.js
node --check src/scan/extractDetailGzip.js
node --check src/db/setupDatabase.js
node --check src/db/importDetailRecords.js
npm test
```
