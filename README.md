# Intern-Dev V2

Node.js ESM pipeline để tải dữ liệu mua sắm công bằng gzip, giữ record crawl dạng NDJSON làm nguồn trung gian chính, map cột nghiệp vụ trong DB layer và import vào SQL Server.

Runtime data như token, gzip, NDJSON/JSON output và log nằm trong `src/data/**`.

## Luồng Chính

```text
Bắt đầu
-> Luồng 1: Lấy token
-> Luồng 2: Scan metadata gzip từ smart-search
-> Giải nén smart-search thành NDJSON raw
-> Làm sạch metadata, nhận diện record mới/cập nhật và chia 3 nhóm input theo bidForm
-> Luồng 3: Tải detail gzip 3 nhóm
-> Luồng 3.2: Tải contractor-result gzip bổ sung kết quả nhà thầu
-> Giải nén detail và contractor-result thành NDJSON raw theo 3 nhóm
-> Luồng 4: Contract PO pipeline từ filtered.ndjson
   -> list-contract-for-po chạy worker riêng
   -> list có contract được đẩy ngay vào detail queue
   -> detail-by-id-for-po chạy worker riêng song song
-> Giải nén Hồ Sơ/Contract PO thành NDJSON raw
-> Luồng 5: Tải HSMT gzip theo NotifyNo từ 2 endpoint HSMT
-> Giải nén HSMT thành NDJSON crawl/extracted
-> Luồng 6: Mapper nghiệp vụ chạy trong DB import, chọn cột cần từ NDJSON crawl
-> Luồng 7: Setup database/schema nếu DB hoặc bảng chưa có
-> Luồng 8: Import DB trực tiếp từ NDJSON crawl và mapper chỉ lấy cột cần
-> Kiểm tra sau import
-> Hoàn tất
```

## Lệnh Theo Thứ Tự

Chạy từ đầu đến import database:

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run scan:gzip:hoso
npm run scan:gzip:hsmt
npm run scan:gzip:hsmt:extract
npm run scan:gzip:hsmt:files -- --dry-run
# Optional OCR after primary-yckt download:
# $env:HSMT_FILE_SELECTION_MODE="primary-yckt"; npm run scan:gzip:hsmt:files -- --limit=10
# npm run stream:worker:hsmt-ocr
# npm run stream:hsmt:ocr:publish -- --limit=10
npm run db:setup
npm run db:import:procurement -- all
npm run db:import:contract-po
npm run db:import:hsmt-yckt-files
```

Kiểm tra code:

```powershell
npm test
npm run test:coverage
```

## Hạ Tầng Docker Local

RabbitMQ và Redis là service chạy riêng, không phải chỉ là thư viện Node. Repo có Docker Compose để dựng hạ tầng local:

```powershell
npm run infra:up
npm run infra:ps
npm run infra:check
```

- `npm run infra:up`: khởi động `rabbitmq` và `redis` bằng Docker.
- `npm run infra:ps`: xem trạng thái container.
- `npm run infra:check`: kiểm tra TCP tới RabbitMQ `5672` và Redis `6379` theo `.env`.
- `npm run infra:down`: dừng hạ tầng local.

RabbitMQ Management UI mặc định ở `http://localhost:15672` với user/pass local `guest/guest`. Redis dùng `redis://localhost:6379/0`. Các port này có thể đổi bằng `RABBITMQ_HOST_PORT`, `RABBITMQ_MANAGEMENT_PORT` và `REDIS_HOST_PORT`.

## Docker Streaming Pipeline

Đường Docker chính hiện tại là streaming. Repo dùng chung image app `msc-pipeline-app:local`, mount `src/data` từ máy host vào container và dùng Redis/RabbitMQ để chia task giữa các worker. Cấu hình số request, retry, cooldown và proxy vẫn lấy từ `.env`, nên tốc độ request không đổi chỉ vì chuyển sang Docker.

```powershell
npm run services:build
npm run services:streaming
```

- `npm run services:build`: build image Node.js cho các service streaming.
- `npm run services:streaming`: dựng RabbitMQ/Redis nếu chưa chạy, lấy token vào Redis, bật worker 3.1/3.2/4/5, rồi chạy Luồng 2 publisher.
- Các bước offline sau crawl như `scan:gzip:hsmt:extract`, `scan:gzip:hsmt:files`, `db:setup`, `db:import:*` vẫn là script riêng để chủ động chạy hoặc bỏ qua.

## CronJob Scheduler

CronJob đã có runner thật:

```powershell
npm run scheduler:start
npm run scheduler:run-now
npm run log:cleanup
npm run log:cleanup:scheduler
npm run data:cleanup:gzip:dry-run
npm run data:consolidate:smart-search-raw:dry-run
npm run data:consolidate:hsmt-file-chunks:dry-run
```

- `scheduler:start`: chạy daemon, đọc `SCHEDULER_CRON` và tới lịch thì chạy command trong `SCHEDULER_COMMAND`.
- `scheduler:run-now`: chạy ngay một lần, bỏ qua lịch; dùng để test cấu hình.
- `pipeline:full`: chạy toàn bộ các step trong `SCHEDULED_PIPELINE_STEPS`.
- `pipeline:streaming:local`: chạy auth + worker 3.1/3.2/4/5 + bulk publisher trong cùng môi trường Node, dùng cho scheduler trong Docker container.
- `log:cleanup`: dọn file log và bảng log theo retention.
- `log:cleanup:scheduler`: chạy CronJob riêng để dọn log định kỳ.
- `data:cleanup:gzip`: dọn `.gz` sau khi import DB thành công; giữ lại NDJSON raw/clean và file PDF/DOCX/RAR/ZIP đã tải.
- `data:consolidate:smart-search-raw`: migrate raw smart-search cũ từ nhiều `page-xxxx.ndjson` về một file `smart-search-pages.raw.ndjson`; dùng khi còn dữ liệu runtime theo format cũ.
- `data:consolidate:hsmt-file-chunks`: migrate chunk HSMT file-download cũ từ nhiều `chunk-xxxx.json` về một file `technical-requirement-file-chunks.ndjson`; dùng khi còn dữ liệu runtime theo format cũ.

Cấu hình chính:

```env
SCHEDULER_ENABLED=true
SCHEDULER_CRON=0 1 * * *
SCHEDULER_TIMEZONE=Asia/Ho_Chi_Minh
SCHEDULER_COMMAND=npm run pipeline:full
SCHEDULER_RUN_ON_START=false
SCHEDULER_POLL_MS=30000
SCHEDULER_LOCK_STALE_MS=86400000
SCHEDULED_PIPELINE_STEPS=streaming,db:setup,db:import:procurement,db:import:contract-po,data:cleanup:gzip
DATA_CLEANUP_GZIP_ENABLED=true
DATA_CLEANUP_GZIP_DRY_RUN=false
```

CronJob dọn log dùng cấu hình riêng để không phụ thuộc lịch crawl:

```env
LOG_RETENTION_DAYS=14
LOG_DB_ENABLED=false
LOG_CLEANUP_SCHEDULER_ENABLED=true
LOG_CLEANUP_CRON=0 0 * * *
LOG_CLEANUP_TIMEZONE=Asia/Ho_Chi_Minh
LOG_CLEANUP_DRY_RUN=false
LOG_CLEANUP_DB_ENABLED=true
```

Mặc định lịch dọn log là 00:00 hằng ngày, trước pipeline 01:00. `LOG_DB_ENABLED=true` cho phép ghi dòng `RESULT` vào bảng `PipelineRunLog`; `LOG_CLEANUP_DB_ENABLED=true` cho phép dọn cả các bảng log DB. Nếu DB chưa setup, tắt `LOG_CLEANUP_DB_ENABLED` để dọn file log trước.

`data:cleanup:gzip` nằm cuối `pipeline:full`, nên chỉ chạy khi `streaming`, `db:setup`, `db:import:procurement` và `db:import:contract-po` đều thành công. Job này chỉ xóa `.gz`, không xóa NDJSON và không xóa file tài liệu HSMT. File PDF/DOCX/RAR/ZIP hiện không lưu binary vào SQL Server; DB chỉ lưu metadata/path/formValue, nên các file này vẫn phải giữ trong `src/data/json/05-hsmt/files/download`.

Mặc định `0 1 * * *` nghĩa là 01:00 hằng ngày theo giờ Việt Nam. Scheduler có lock file để tránh chạy chồng phiên; nếu tới lịch mà phiên cũ chưa xong, job mới sẽ bị skip và ghi log.

Chạy CronJob bằng Docker:

```powershell
docker compose --profile streaming up -d rabbitmq redis scheduler-service
```

Trong Docker, `scheduler-service` override `SCHEDULED_PIPELINE_STREAMING_COMMAND=npm run pipeline:streaming:local` để không gọi Docker từ trong Docker. Nếu chỉ muốn scheduler crawl gzip mà không setup/import DB, rút gọn `SCHEDULED_PIPELINE_STEPS` còn `streaming`.

Thứ tự runtime:

```text
auth-redis-service
-> lưu token vào Redis
-> start streaming-detail-worker-service
-> start streaming-contractor-result-worker-service
-> start streaming-hoso-worker-service
-> start streaming-hsmt-worker-service
-> streaming-bulk-publisher-service tải smart-search theo batch page
-> mỗi batch 2 page mặc định tương đương khoảng 100 record
-> lọc record mới hoặc record cũ đã cập nhật rồi publish task sang queue detail/contractor-result/hoso ngay
-> Luồng 3.1 detail gom đủ batch detail-ready rồi publish một hsmt batch
-> Luồng 5 nhận batch và tự tải HSMT theo cấu hình HSMT trong .env
-> Luồng 5.1/5.2 chạy ngay khi Detail + HSMT xong; không chờ Luồng 4 Ho-so drain hết
-> worker nhận task và tải gzip song song khi Luồng 2 vẫn đang tải batch sau
-> publisher gửi done message cho detail/contractor-result/hoso
-> detail worker gửi done message cho hsmt sau khi drain xong detail queue
-> worker drain queue rồi tự thoát
```

Các biến chính:

- `STREAMING_PUBLISH_PAGE_BATCH_SIZE=2`: số page Luồng 2 tải xong rồi publish task; với `PAGE_SIZE=50` thì tương đương 100 record mỗi batch.
- `STREAMING_DETAIL_HSMT_BATCH_SIZE=100`: số detail record Luồng 3.1 gom lại trước khi publish một batch HSMT cho Luồng 5.
- `STREAMING_PURGE_QUEUES_ON_START=true`: xóa task cũ trước run mới.
- `STREAMING_WORKER_STOP_ON_DONE=true`: worker tự dừng khi nhận message `done`.
- `RABBITMQ_PREFETCH=3`: số message mặc định một worker được giữ chưa ack. Có thể tách theo worker bằng `RABBITMQ_PREFETCH_DETAIL`, `RABBITMQ_PREFETCH_CONTRACTOR_RESULT`, `RABBITMQ_PREFETCH_HOSO`, `RABBITMQ_PREFETCH_HSMT`; profile nhanh hiện tại giữ Hoso `4` và HSMT `2` để tăng tốc nhưng vẫn không nhân thêm nhiều consumer cùng queue.
- `RABBITMQ_CONNECT_ATTEMPTS=30`, `RABBITMQ_CONNECT_RETRY_DELAY_MS=2000`: số lần worker/publisher thử kết nối lại RabbitMQ khi Docker vừa khởi động và cổng `5672` chưa nhận kết nối.
- `PROXY_MANAGER_FAILURE_THRESHOLD=2`: proxy bị lỗi retryable đủ 2 lần liên tiếp sẽ bị đưa vào cooldown.
- `PROXY_MANAGER_DEFAULT_COOLDOWN_MS=180000`: proxy đang cooldown bị bỏ qua trong round-robin; nếu toàn bộ proxy đều cooldown thì worker fallback direct để tránh timeout dây chuyền.

Luồng 2 incremental:

- Key chống trùng là `id`, fallback `notifyId`.
- Record chưa có trong `filtered.ndjson` được coi là record mới.
- Record đã có nhưng `notifyVersion`, thời gian nguồn hoặc hash nội dung thay đổi được coi là record cập nhật và vẫn publish lại task cho Luồng 3.1/3.2/4.
- Các field sinh thêm trong output là `sourceUpdatedAt`, `sourceChangeVersion`, `sourceChangeHash`.
- `sourceUpdatedAt` lấy mốc mới nhất theo thứ tự field nguồn: `publicDateKqlcnt`, `publicDateKqmt`, `decisionDate`, `publicDate`, `originalPublicDate`.
- `SCAN_EARLY_EXIT_ON_EXISTING=true` chỉ dừng sớm khi gặp record đã tồn tại và không thay đổi; record cập nhật không bị bỏ qua.

Ghi chú vận hành:

- Luồng 3.1 worker tải detail gzip theo task.
- Luồng 3.2 worker tải contractor-result theo task riêng.
- Luồng 4 worker tải Contract PO list và detail theo từng `notifyNo`.
- Luồng 5 worker nhận batch HSMT từ Luồng 3.1 sau khi một cục detail đã sẵn sàng, rồi chạy theo `HSMT_CONCURRENCY_PER_GROUP` và `HSMT_REQUEST_DELAY_MS`.
- Luồng 5.1/5.2 chỉ phụ thuộc HSMT gzip, nên orchestration cho chạy ngay sau khi Luồng 3.1 và 5 xong; Luồng 4 có thể tiếp tục chạy song song.
- Khi chạy `hsmt-files-service` trong Docker, endpoint tải file phải trỏ về host bằng `DOCKER_FILE_DOWNLOAD_BROWSER_PUBLIC_URL`; nếu để `localhost` trong container thì request sẽ gọi nhầm vào chính container và toàn bộ file sẽ `fetch failed`.
- Proxy pool cho Luồng 3/3.2/4 được sắp theo latency thấp trước; proxy lỗi bị cooldown tạm thời và tự quay lại pool sau thời gian cấu hình.
- NDJSON crawl là nguồn chính; không sinh mapped JSON lớn trong luồng chính.

Các script hiện dùng:

- `npm run auth:token`: lấy runtime token/cookie và lưu vào `src/data/json/01-auth/runtime-token.json`.
- `npm run scan:gzip:bulk`: tải smart-search gzip, giữ raw `.gz`, giải nén ra NDJSON raw theo page, tạo `filtered.ndjson` và 3 file input detail dạng NDJSON.
- `npm run scan:gzip:details`: lệnh legacy/gộp, đọc 3 file input, tải detail gzip, sau đó tải thêm contractor-result nếu `DETAIL_CONTRACTOR_RESULT_ENABLED=true`.
- `npm run scan:gzip:detail-only`: Luồng 3.1, chỉ tải detail gzip/raw để Luồng 5 có thể chạy sớm hơn.
- `npm run scan:gzip:contractor-result`: Luồng 3.2, chỉ tải contractor-result gzip/raw riêng, không chặn detail chính.
- `npm run scan:gzip:hoso`: đọc `filtered.ndjson`, chạy pipeline `list-contract-for-po -> detail-by-id-for-po` bằng 2 nhóm worker song song; lệnh này không import DB.
- `npm run scan:gzip:hoso:extract`: không gọi web; giải nén các Contract PO `.gz` đã tải thành NDJSON raw/clean nếu cần.
- `npm run scan:gzip:hsmt`: Luồng 5 mới, đọc `filtered.ndjson`, chia 3 nhóm theo `bidForm`, gọi 2 endpoint HSMT theo `notifyNo` và các field DTO bổ sung từ raw detail, lưu gzip thật và ghi raw/clean HSMT `.ndjson`.
- `npm run scan:gzip:hsmt:extract`: không gọi web; giải nén các HSMT `.gz` đã tải thành NDJSON theo nhóm, rebuild raw/clean chính và ghi manifest so sánh schema `detail` với `ttc-ldt`.
- `npm run scan:gzip:hsmt:files`: đọc HSMT NDJSON đã giải nén và tải file YCKT/HSMT theo `FILE_DOWNLOAD_BROWSER_PUBLIC_URL`. Mặc định `HSMT_FILE_SELECTION_MODE=legacy` giữ luồng cũ: lọc file `Yêu cầu kỹ thuật`, chia chunk và tải toàn bộ file match. Dùng `HSMT_FILE_SELECTION_MODE=compare` để sinh thêm diff selector mới mà vẫn giữ hành vi tải legacy; dùng `HSMT_FILE_SELECTION_MODE=primary-yckt` để chọn primary/fallback YCKT theo role/score, tải selected source, giải nén `.zip/.rar/.7z` bằng 7-Zip nếu cần và ghi `selected-pdf` cho OCR. Có thể truyền `-- --dry-run`, `-- --limit=100` hoặc `-- --mode=compare`.
  - Khi dùng endpoint file public trực tiếp `https://filemsc.muasamcong.gov.vn/edoc-proxy-service/api/un-security/file/share`, trên Windows/Node có thể cần chạy với `$env:NODE_OPTIONS="--use-system-ca"` để verify certificate bằng Windows CA store.
- `npm run db:setup`: tạo database/schema/bảng nghiệp vụ nếu chưa có.
- `npm run db:import:procurement`: đọc NDJSON crawl của Luồng 2/3, map cột cần trong DB layer và insert; dùng `-- all` để import đủ 3 nhóm.
- `npm run db:import:contract-po`: đọc raw Contract PO NDJSON, normalize trong DB layer rồi insert `ThongTinChuYeuHopDong`, `ThongTinChiTietHopDong` và các bảng cha liên quan.
- `npm run db:import:hsmt-yckt-files`: đọc `yckt-download-manifest.ndjson` và OCR results nếu có, chỉ lấy PDF đã validate, nối theo `notifyNo -> HoSoMoiThau.tbmtId` và cập nhật `HoSoMoiThau.FileTaiLieu`.
- `npm test`: chạy test suite bằng `node --test`.
- `npm run test:coverage`: chạy toàn bộ test và in coverage bằng Node test coverage.

Nếu web bị chặn khi đang tải Luồng 4, dừng job tải web rồi chạy recovery offline:

```powershell
npm run scan:gzip:hoso:extract
npm run db:setup
npm run db:import:contract-po
```

Lệnh recovery chỉ dùng các file đã có ở `src/data/json/04-ho-so/**/gzip`, không lấy thêm token và không gọi endpoint.

## HSMT YCKT OCR

OCR la buoc 5.3 sau `scan:gzip:hsmt:files`. Buoc nay khong tai lai file va khong giai nen archive; no chi doc cac row `status="selected"` co `selectedPdfPath` trong `src/data/json/05-hsmt/files/download/yckt-download-manifest.ndjson`.

Dieu kien dau vao:

```powershell
$env:HSMT_FILE_SELECTION_MODE="primary-yckt"
npm run scan:gzip:hsmt:files -- --limit=10
```

Chay pilot OCR qua RabbitMQ:

```powershell
npm run infra:up
npm run stream:worker:hsmt-ocr
npm run stream:hsmt:ocr:publish -- --limit=10
```

May chay worker OCR can cai Python `pdfplumber`, `ocrmypdf`, Tesseract language `vie` va Ghostscript. `pipeline:streaming:local` chi tu chay OCR khi `HSMT_YCKT_OCR_ENABLED=true`; mac dinh tat de khong lam hong pipeline tren may chua co OCR toolchain. Docker image streaming hien tai chua dong goi OCR toolchain.

Output OCR:

```text
src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-results.ndjson
src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-failures.ndjson
src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-skips.ndjson
src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-journal.ndjson
src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-summary.json
src/data/json/05-hsmt/ocr-pdf/IB...__fileId__file-name.ocr.pdf
```

## Folder Output

```text
src/data/json/01-auth/runtime-token.json

src/data/json/02-smart-search/gzip/page-xxxx.gz
src/data/json/02-smart-search/raw/smart-search-pages.raw.ndjson

src/data/json/02-smart-search/clean/filtered.ndjson
src/data/json/02-smart-search/clean/detail-input/ttc-ldt.ndjson
src/data/json/02-smart-search/clean/detail-input/ttc-vk-adb.ndjson
src/data/json/02-smart-search/clean/detail-input/detail.ndjson

src/data/json/03-detail/gzip/ttc-ldt/*.gz
src/data/json/03-detail/gzip/ttc-vk-adb/*.gz
src/data/json/03-detail/gzip/detail/*.gz

src/data/json/03-detail/raw/ttc-ldt.ndjson
src/data/json/03-detail/raw/ttc-vk-adb.ndjson
src/data/json/03-detail/raw/detail.ndjson
src/data/json/03-detail/raw/manifest.json

src/data/json/03-detail/contractor-result/gzip/ttc-ldt/*.gz
src/data/json/03-detail/contractor-result/gzip/ttc-vk-adb/*.gz
src/data/json/03-detail/contractor-result/gzip/detail/*.gz
src/data/json/03-detail/contractor-result/raw/ttc-ldt.ndjson
src/data/json/03-detail/contractor-result/raw/ttc-vk-adb.ndjson
src/data/json/03-detail/contractor-result/raw/detail.ndjson
src/data/json/03-detail/contractor-result/raw/manifest.json

src/data/json/02-smart-search/contract-search/gzip/contract-search-page-xxxx.gz
src/data/json/02-smart-search/contract-search/raw/contract-search-page-xxxx.ndjson
src/data/json/02-smart-search/contract-search/clean/contract-source.ndjson
src/data/json/04-ho-so/list/gzip/*.gz
src/data/json/04-ho-so/list/raw/contract-po-list.raw.ndjson
src/data/json/04-ho-so/list/clean/contract-po-list.clean.ndjson
src/data/json/04-ho-so/detail/gzip/*.gz
src/data/json/04-ho-so/detail/raw/contract-po-detail.raw.ndjson
src/data/json/04-ho-so/detail/clean/contract-po-detail.clean.ndjson
src/data/json/04-ho-so/manifest.json
src/data/json/04-ho-so/extract-manifest.json

src/data/json/05-hsmt/gzip/detail/*.gz
src/data/json/05-hsmt/gzip/ttc-ldt/*.gz
src/data/json/05-hsmt/gzip/ttc-vk-adb/*.gz
src/data/json/05-hsmt/raw/tbmcgtt-hsmt.raw.ndjson
src/data/json/05-hsmt/raw/tbmt-hsmt.raw.ndjson
src/data/json/05-hsmt/clean/tbmcgtt-hsmt.ndjson
src/data/json/05-hsmt/clean/tbmt-hsmt.ndjson
src/data/json/05-hsmt/manifest.json
src/data/json/05-hsmt/extracted/*.ndjson
src/data/json/05-hsmt/extract-manifest.json
src/data/json/05-hsmt/files/technical-requirement-files.ndjson
src/data/json/05-hsmt/files/technical-requirement-files-manifest.json
src/data/json/05-hsmt/files/chunks/technical-requirement-file-chunks.ndjson
src/data/json/05-hsmt/files/selection/yckt-file-candidates.ndjson
src/data/json/05-hsmt/files/selection/yckt-file-selection-manifest.ndjson
src/data/json/05-hsmt/files/selection/yckt-file-compare.ndjson
src/data/json/05-hsmt/files/cache/yckt-remote-info-cache.json
src/data/json/05-hsmt/files/download/yckt-download-manifest.ndjson
src/data/json/05-hsmt/files/download/yckt-download-failures.ndjson
src/data/json/05-hsmt/files/download/yckt-download-skips.ndjson
src/data/json/05-hsmt/files/download/yckt-download-journal.ndjson
src/data/json/05-hsmt/files/download/detail/IB...__file-name__fileId.ext
src/data/json/05-hsmt/files/download/ttc-ldt/IB...__file-name__fileId.ext
src/data/json/05-hsmt/files/selected-source/IB...__fileId__file-name.ext
src/data/json/05-hsmt/files/selected-pdf/IB...__fileId__file-name.pdf

src/data/log/*.log
```

## Chạy Lần Đầu Và Chạy Lại

Hệ thống không dùng một flag riêng để đánh dấu “lần đầu”. Trạng thái được xác định từ file runtime và database:

- Nếu `src/data/json/**` chưa có gzip/NDJSON và database nghiệp vụ đang rỗng, đó là lần chạy đầu.
- Nếu đã có `.gz`, `.ndjson` hoặc `.json` cũ, đó là lần chạy lại/resume.
- Nếu database nghiệp vụ đã có dữ liệu, `db:import:procurement` sẽ dừng để tránh insert trùng.

Khi chạy lại lần 2/lần 3:

- Luồng 2 local `scan:gzip:bulk` với `MERGE_MODE=incremental` sẽ đọc `filtered.ndjson`, bỏ record trùng không đổi theo key `id/notifyId`, thêm record mới hoặc record đã cập nhật lên đầu và có thể dừng sớm khi gặp record đã tồn tại nhưng không thay đổi nếu `SCAN_EARLY_EXIT_ON_EXISTING=true`.
- Luồng 2 streaming `stream:bulk` cũng đọc `filtered.ndjson`; với `MERGE_MODE=incremental`, record đã có và không đổi sẽ không publish task lại cho Luồng 3.1/3.2/4, còn record đã cập nhật vẫn publish lại.
- Nếu `MERGE_MODE=replace`, `filtered.ndjson` được ghi lại theo phạm vi page hiện tại, phù hợp khi muốn chạy lại từ đầu phạm vi crawl.
- `DETAIL_FORCE_REFRESH=false`, `DETAIL_CONTRACTOR_RESULT_FORCE_REFRESH=false`, `CONTRACT_PO_FORCE_REFRESH=false`, `HSMT_FORCE_REFRESH=false` giúp các luồng sau dùng lại gzip hợp lệ đã có và chỉ tải phần thiếu/hỏng.
- Luồng 5.2 với `HSMT_FILE_DOWNLOAD_FORCE_REFRESH=false` sẽ bỏ qua file binary đã tải đủ.
- Luồng 5.2 mặc định dùng `HSMT_FILE_SELECTION_MODE=legacy`. Đặt `compare` để benchmark selector YCKT mới song song với output legacy; đặt `primary-yckt` để chỉ tải primary/fallback YCKT và sinh `selected-pdf` cho OCR. Khi bật `primary-yckt` và gặp `.zip/.rar/.7z`, máy chạy script cần có 7-Zip theo `HSMT_FILE_ARCHIVE_TOOL_PATH`.
- Import Contract PO có kiểm tra nhà thầu/gói thầu/hợp đồng đã tồn tại và bỏ qua hợp đồng trùng theo `goiThauId + SoHieuHopDong`.

Lưu ý: các file `.json` cũ trong `src/data/json/**` vẫn có thể được đọc fallback trong giai đoạn chuyển đổi sang NDJSON. Run mới sẽ ghi output record dạng `.ndjson`.

## Log Chạy Luồng

Mỗi lệnh trong pipeline ghi một file log riêng trong `src/data/log/*.log`.

- `auth:token` -> `auth-token-*.log`.
- `auth:token:redis` -> `auth-token-redis-*.log` và `auth-token-*.log`.
- `scan:gzip:bulk` -> `bulk-gzip-*.log`.
- `scan:gzip:details` -> `detail-gzip-*.log`.
- `scan:gzip:hoso` -> `contract-po-gzip-*.log`.
- `scan:gzip:hoso:extract` -> `contract-po-extract-offline-*.log`.
- `scan:gzip:hsmt` -> `hsmt-gzip-*.log`.
- `scan:gzip:hsmt:extract` -> `hsmt-extract-offline-*.log`.
- `scan:gzip:hsmt:files` -> `hsmt-technical-file-download-*.log`.
- `db:setup` -> `db-setup-*.log`.
- `db:import:procurement` -> `db-import-procurement-*.log`.
- `db:import:contract-po` -> `db-import-contract-po-*.log`.
- `log:cleanup` -> `log-cleanup-*.log`.

Trong mỗi log, dòng `RESULT` là kết quả cuối cùng của luồng:

- `status=success`: luồng chạy xong và có summary.
- `status=failed`: luồng lỗi, log có `error.message`, `code`, `statusCode` nếu có.
- `flow`: metadata chuẩn gồm `flowNumber`, `flowName`, `script`, `command`, `phase`.
- Summary thường gồm thời gian `durationSeconds`, `durationMinutes`, đường dẫn output, số dòng đọc/ghi, số file tải, số lỗi hoặc số record insert tùy luồng.

Khi một luồng đang tải gzip, log cũng ghi các dòng `gzip download chunk`. Mỗi chunk có:

- `totalGzipInChunk`: tổng số file gzip trong chunk đó.
- `ids`: danh sách ID chính, ví dụ page id, `notifyNo`, hoặc contract id.
- `items`: chi tiết từng gzip gồm `id`, `fileName`, `filePath`, `bytes`, `source`.
- `lines`: dạng dễ đọc, ví dụ:

```text
Tong so gzip trong chunk do: 25
ID:IB2600... file:IB2600....gz
ID:IB2600... file:IB2600....gz
```

## Nhóm API

`scan:gzip:bulk` chia record theo `bidForm`:

- `ttc-ldt.ndjson`: `CGTT`, `CHCT`, `DTHC`, `DTRR`, `TVCN`.
- `ttc-vk-adb.ndjson`: `KHAC`.
- `detail.ndjson`: `CGTTRG`.

Mỗi record clean metadata luôn giữ các field lõi để gọi detail: `id`, `notifyId`, `notifyNo`, `bidForm`, `status`, `statusForNotify`.
Ngoài ra luồng 2 giữ thêm whitelist field từ smart-search để mapper có thể bù dữ liệu khi detail response bị thiếu/null/rỗng, ví dụ `bidCloseDate`, `bidOpenDate`, `investorCode`, `investorName`, `locations`, `contractorName`, `bidPrice`, `decisionDate`, `planNo`, `planType`, `originalPublicDate`, `processApply`, `bidName`, `investField`, `isDomestic`, `bidMode`.
Whitelist này đã được mở rộng theo các alias đang map vào database và theo logic cập nhật nguồn, ví dụ `planName`, `projectName`, `capitalDetail`, `contractType`, `ctype`, `bidEstimatePrice`, `bidGuaranteeValue`, `decisionNo`, `decisionAgency`, `lotNo`, `lotName`, `reofferPriceFinal`, `winningPrice`, `chapterCode`, `formCode`, `formValue`, `notifyVersion`, `publicDate`, `publicDateKqlcnt`, `publicDateKqmt`, `bidRealityOpenDate`, `bidWinningPrice`, `winningCode`, `winningContractorName`.

Endpoint detail:

- `ttc-ldt` -> `DETAIL_URL_LDT`.
- `ttc-vk-adb` -> `DETAIL_URL_VK_ADB`.
- `detail` -> `DETAIL_URL_CGTTRG`.

Endpoint contractor-result bổ sung trong Luồng 3:

- `ttc-ldt` -> `CONTRACTOR_RESULT_URL_EXPOSE`, payload `{ "id", "notifyId", "notifyNo", "bidForm" }`.
- `ttc-vk-adb` -> `CONTRACTOR_RESULT_URL_EXPOSE`, payload `{ "id", "notifyId", "notifyNo", "bidForm" }`.
- `detail` -> `CONTRACTOR_RESULT_URL_DETAIL`, payload `{ "id", "notifyId", "notifyNo", "bidForm" }`.
- Raw contractor-result được lưu riêng để mapper ưu tiên cho `NhaThau`, `KetQuaChaoGiaTrucTuyen`, `KetQuaLuaChonNhaThau` mà không làm sai các bảng thông tin gói thầu.

Endpoint Hồ Sơ/Contract PO:

- Luồng 4 đọc `src/data/json/02-smart-search/clean/filtered.ndjson`.
- Nhóm worker list gọi `CONTRACT_PO_LIST_URL` cho từng `notifyNo`, payload `{ "notifyNo": "..." }`.
- Nếu list response rỗng, record đó được lưu audit ở gzip/raw/clean list và không đẩy vào detail queue.
- Nếu list response có contract, contract được đẩy ngay vào detail queue.
- Nhóm worker detail chạy song song và gọi `CONTRACT_PO_DETAIL_URL`, payload `{ "id": "..." }`.
- Cả 2 endpoint Contract PO đều dùng token runtime trong query `?token=`.
- Raw Contract PO giữ response sau giải nén.
- Clean Contract PO giữ các field/alias cần map DB như `contractCode`, `contractSignDate`, `status`, `contractName`, `ctName`, `contractType`, `timeBidding`, `contractPeriodText`, `priceBefore`, `vatPrice`, `priceAfter`, `ctPriceAfter`, `contractorCode`, `contractorName`, `winningCode`, `winningContractorName`.

## Raw Và Clean

Từ lúc cập nhật luồng mới, quy ước dữ liệu là:

- `gzip`: file nén gốc từ endpoint.
- `raw`: NDJSON sau giải nén, gần response gốc nhất có thể.
- `clean`: NDJSON đã chọn field, xử lý alias và chuẩn hóa để map/import DB.

Manifest, token, summary và output mapping dạng object vẫn là JSON. Dữ liệu crawl dạng record sau giải nén mới dùng NDJSON.

Database import trực tiếp từ NDJSON crawl/raw. Nếu phát hiện thiếu alias, sửa mapper/whitelist rồi import lại từ NDJSON crawl, không cần tải web lại.

## Database

`db:setup` dùng `DB_DATABASE` trong `.env`.

Nếu database chưa tồn tại, job sẽ tạo database. Nếu schema hoặc bảng nghiệp vụ chưa có, job sẽ tạo phần còn thiếu. Job này không xóa dữ liệu cũ.

Quan hệ chính:

```text
ChuDauTu ─┐
BenMoiThau ─┼─> ThongTinGoiThau ─┬─> ThongBaoMoiThau ─┬─> ThongTinChung ─┬─> ThongTinCoBan
NhaThau ────┘                     │                    │                  ├─> ThongTinDuThau
                                  │                    │                  ├─> ThongTinHangHoa
                                  │                    │                  ├─> ThongTinChaoGia ─> LoThau
                                  │                    │                  ├─> ThongTinChungKHLCNT
                                  │                    │                  └─> ThongTinQuyetDinhPheDuyet
                                  │                    └─> HoSoMoiThau
                                  ├─> DiaDiem
                                  ├─> KetQuaChaoGiaTrucTuyen
                                  ├─> KetQuaLuaChonNhaThau
                                  └─> ThongTinChuYeuHopDong ─> ThongTinChiTietHopDong
```

Các bảng/cột nghiệp vụ hiện được tạo:

| Bảng | Cột DB chính | Trường mapping nguồn | Mô tả |
| --- | --- | --- | --- |
| `ChuDauTu` | `chuDauTuId`, `MaChuDauTu`, `TenChuDauTu` | `investorCode`, `investorName` | Danh mục chủ đầu tư. |
| `BenMoiThau` | `benMoiThauId`, `MaBenMoiThau`, `TenBenMoiThau` | `procuringEntityCode`, `procuringEntityName` | Danh mục bên mời thầu. |
| `NhaThau` | `nhaThauId`, `MaDinhDanh`, `TenNhaThau` | `contractorCode`, `winningCode`, `contractorName`, `winningContractorName` | Danh mục nhà thầu. |
| `ThongTinGoiThau` | `goiThauId`, `chuDauTuId`, `benMoiThauId`, `nhaThauId`, `QuyTrinhApDung`, `MaGoiThau`, `TenGoiThau`, `ChiTietNguonVon`, `LinhVucDauThau`, `TrangThaiThongBao`, `HinhThucLCNT`, `LoaiHopDong`, `GiaDuToanGT`, `GiaGT`, `GiaGTDD`, `TrongNuocHoacNgoaiNuoc`, `PhuongThucLCNT`, `ThoiGianThucHienGT`, `GTCoNhieuPhanLo` | `id`, `notifyId`, `bidId`, `processApply`, `bidNo`, `bidName`, `capitalDetail`, `investField`, `statusForNotify`, `bidForm`, `contractType`, `ctype`, `bidEstimatePrice`, `bidPrice`, `isDomestic`, `bidMode`, `timeBidding`, `cperiod`, `isMultiLot` | Bảng trung tâm của gói thầu; `statusForNotify=CNTTT` được lưu vào `TrangThaiThongBao`. |
| `ThongBaoMoiThau` | `tbmtId`, `goiThauId` | `notifyId`, `notifyNo` | Thông báo mời thầu, nối gói thầu với thông tin chung và HSMT. |
| `ThongTinChung` | `ttChungId`, `tbmtId` | Sinh identity trong DB, FK từ `ThongBaoMoiThau` | Nút cha cho các bảng con theo thông báo mời thầu. |
| `ThongTinCoBan` | `ttcbId`, `ttChungId`, `MaTBMT`, `NgayDangTaiThau` | `notifyNo`, `originalPublicDate`, `publicDate` | Thông tin cơ bản của thông báo/gói thầu. |
| `ThongTinChungKHLCNT` | `ttKhlcntId`, `ttChungId`, `MaKLCNT`, `TenKHLCNT`, `TenDuAn`, `LoaiKeHoach` | `planNo`, `planName`, `projectName`, `pName`, `planType` | Thông tin kế hoạch lựa chọn nhà thầu. |
| `ThongTinDuThau` | `ttdtId`, `ttChungId`, `ThoiDiemDongThau`, `ThoiDiemMoThau`, `HieuLucHSMT`, `SoTienBaoDam`, `HinhThucBaoDam`, `HinhThucDT` | `bidCloseDate`, `bidOpenDate`, `bidValidityPeriod`, `bidGuaranteeValue`, `guaranteeValue`, `bidGuaranteeForm`, `guaranteeForm`, `isInternet` | Thông tin đóng/mở thầu, hiệu lực và bảo đảm dự thầu. |
| `LoThau` | `loThauId`, `MaPhan`, `TenPhan` | `lotNo`, `lotName` | Thông tin phần/lô thầu. |
| `ThongTinChaoGia` | `ttChaoGiaId`, `ttChungId`, `loThauId`, `ThoiDiemBDCG`, `ThoiDiemKTCG`, `GiaDuToanPhanLo`, `GiaTranVND`, `BuocGiaVND` | `reofferStartDate`, `reofferEndDate`, `lotEstimatePrice`, `ceilingPrice`, `stepPrice` | Thông tin chào giá trực tuyến theo thông tin chung/lô thầu. |
| `ThongTinHangHoa` | `hangHoaId`, `ttChungId`, `TenHangHoa`, `KyMaHieu`, `NhanHieu`, `NamSanXuat`, `XuatXu`, `HangSanXuat`, `ThongSoKyThuat`, `DonViTinh`, `KhoiLuong`, `ThoiGianGiaoHangSomNhat`, `ThoiGianGiaoHangMuonNhat`, `DiaDiemGiaoHang`, `YeuCauKhac` | `formValue`: `name`, `code`, `brand`, `manufactureYear`, `goodsOrigin`, `manufacture`, `specification`, `uom`, `qty`, `earliestDeliveryDate`, `laterDeliveryDate`, `projectPlace`, `otherRequirement` | Danh sách hàng hóa và thông số kỹ thuật. |
| `ThongTinQuyetDinhPheDuyet` | `qdpdId`, `ttChungId`, `SoQuyetDinhPD`, `CoQuanBanHanhQD`, `MaFile`, `TenFile` | `decisionNo`, `decisionAgency`, `decisionFileId`, `decisionFileName` | Quyết định phê duyệt và file quyết định. |
| `DiaDiem` | `diaDiemId`, `goiThauId`, `TenQuanHuyen`, `TenTinhThanh`, `TenPhuongXa` | `locations[].districtName`, `locations[].provName`, `locations[].wardName` | Địa điểm thực hiện gói thầu. |
| `KetQuaChaoGiaTrucTuyen` | `kqChaoGiaId`, `goiThauId`, `GiaDuThau`, `GiaDuThauCuoiCung`, `ThoiGianChaoGiaCuoiCung`, `SoLanChaoGia` | `bidPrice`, `bidFinalPrice`, `reofferPriceFinal`, `reofferDate`, `reofferTimes` | Kết quả chào giá trực tuyến. |
| `KetQuaLuaChonNhaThau` | `kqId`, `goiThauId`, `NgayPD`, `TrangThaiPD`, `DonGiaTrungThau`, `ThanhTien` | `decisionDate`, `approvalStatus`, `unitPrice`, `priceBefore`, `totalPrice`, `priceAfter`, `winningPrice` | Kết quả lựa chọn nhà thầu. |
| `HoSoMoiThau` | `hsmtId`, `tbmtId`, `Phan2YeuCauKyThuat`, `MauDuLieu`, `FileTaiLieu` | HSMT `chapterCode`, `formCode`, `formValue`, file `fileId`, `fileName`, `fileType`, `downloadPath` | Lưu metadata/path/formValue HSMT; không lưu binary PDF/DOCX/RAR/ZIP trong DB. |
| `ThongTinChuYeuHopDong` | `hopDongId`, `goiThauId`, `SoHieuHopDong`, `NgayKiHopDong`, `TrangThaihopDong` | Contract PO `contractCode`, `contractSignDate`, `status` | Thông tin hợp đồng chính từ Contract PO. |
| `ThongTinChiTietHopDong` | `ctHopDongId`, `hopDongId`, `TenHopDong`, `LoaiHopDong`, `ThoiGianThucHienGoiThau`, `ThoiGianThucHienHopDong`, `NgayHopDongHieuLuc`, `GiaTruocThue_VNĐ`, `Thue_VNĐ`, `GiaSauThue_VNĐ` | `contractName`, `ctName`, `contractType`, `timeBidding`, `contractPeriodText`, `contractEffectiveDate`, `priceBefore`, `vatPrice`, `priceAfter`, `ctPriceAfter` | Chi tiết hợp đồng, thời gian hiệu lực và giá trị trước/sau thuế. |
| `PipelineRunLog` | `runLogId`, `runId`, `flowNumber`, `flowName`, `script`, `command`, `status`, `logFile`, `startedAt`, `finishedAt`, `durationMs`, `summaryJson`, `createdAt` | Dòng `RESULT` của từng job khi `LOG_DB_ENABLED=true` | Log tổng hợp mỗi lần chạy job. |
| `PipelineStepLog` | `stepLogId`, `runLogId`, `eventTime`, `level`, `message`, `detailJson`, `logFile` | Event chi tiết theo job nếu mở rộng DB logging | Log chi tiết theo bước/event, FK về `PipelineRunLog`. |
| `PipelineLogCleanup` | `cleanupId`, `cleanupRunId`, `startedAt`, `finishedAt`, `retentionDays`, `cutoffAt`, `deletedFileCount`, `deletedDbRunRows`, `deletedDbStepRows`, `deletedDbCleanupRows`, `status`, `errorMessage`, `createdAt` | Kết quả `log:cleanup` khi `LOG_CLEANUP_DB_ENABLED=true` | Audit các lần dọn log định kỳ. |

Import hiện yêu cầu các bảng nghiệp vụ đang rỗng để tránh insert trùng. Nếu cần import lặp vào database đã có dữ liệu, cần bổ sung cơ chế merge/upsert riêng.

## Rule Mapping

Rule áp dụng khi map và insert dữ liệu nghiệp vụ:

- Không có field trong response, kể cả sau khi dò alias -> `"Không có dữ liệu"`.
- Có field nhưng value là `null` -> SQL `NULL`.
- Có field nhưng value là chuỗi rỗng hoặc chỉ có khoảng trắng -> `""`.
- Cột số/ngày/bit/id không ép chữ `"Không có dữ liệu"` vào SQL; giá trị thiếu hoặc không parse được sẽ thành SQL `NULL`.
- Khóa kỹ thuật như `goiThauId`, `tbmtId`, `ttChungId`, `loThauId`, `nhaThauId` không dùng marker `"Không có dữ liệu"` để tránh trùng khóa.

Mapping nghiệp vụ nằm ở:

```text
src/db/procurementFieldMapping.js
src/db/procurementDbMapper.js
src/db/importProcurementCrawlGroup.js
src/db/contractPoCrawlMapper.js
src/db/importContractPoRecords.js
```

## Cấu Hình Chính

```env
PAGE_START=0
PAGE_END=199
PAGE_SIZE=50
CONCURRENCY=10
REQUEST_TIMEOUT_MS=60000
RETRY_DELAY_MS=30000
ADAPTIVE_CONCURRENCY=true
ADAPTIVE_STABLE_SUCCESSES=25
ADAPTIVE_SHORT_COOLDOWN_MS=60000
FORCE_REFRESH=true
MERGE_MODE=incremental
SCAN_EARLY_EXIT_ON_EXISTING=true

BID_CLOSE_DATE_TO=now

DETAIL_FORCE_REFRESH=false
DETAIL_GROUP_PARALLELISM=2
DETAIL_CONCURRENCY_PER_GROUP=2
DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY=true
DETAIL_REQUEST_DELAY_MS=250
DETAIL_MAX_ATTEMPTS=12
DETAIL_COOLDOWN_MS=180000
DETAIL_COOLDOWN_EVERY_FAILURES=3
DETAIL_CONTRACTOR_RESULT_ENABLED=true
DETAIL_CONTRACTOR_RESULT_FORCE_REFRESH=false
DETAIL_CONTRACTOR_RESULT_REQUIRED=false

CONTRACT_PO_CONCURRENCY=4
CONTRACT_PO_REQUEST_DELAY_MS=150
CONTRACT_PO_PIPELINE_ENABLED=true
CONTRACT_PO_SOURCE_MODE=filtered-list-discovery
CONTRACT_PO_LIST_CONCURRENCY=4
CONTRACT_PO_DETAIL_CONCURRENCY=4
CONTRACT_PO_LIST_REQUEST_DELAY_MS=150
CONTRACT_PO_DETAIL_REQUEST_DELAY_MS=150
CONTRACT_PO_FORCE_REFRESH=false
CONTRACT_PO_MAX_ATTEMPTS=8
CONTRACT_PO_COOLDOWN_MS=90000
CONTRACT_PO_COOLDOWN_EVERY_FAILURES=5

HSMT_CONCURRENCY_PER_GROUP=4
HSMT_REQUEST_DELAY_MS=150
HSMT_MAX_ATTEMPTS=8
HSMT_COOLDOWN_MS=90000
HSMT_COOLDOWN_EVERY_FAILURES=5
HSMT_FILE_DOWNLOAD_CONCURRENCY=4
HSMT_FILE_DOWNLOAD_DELAY_MS=100
HSMT_FILE_DOWNLOAD_TIMEOUT_MS=30000
HSMT_FILE_DOWNLOAD_RETRY_DELAY_MS=5000
HSMT_FILE_DOWNLOAD_MAX_ATTEMPTS=3

DB_SERVER=localhost
DB_PORT=1433
DB_DATABASE=WareHouseV2
DB_USER=
DB_PASSWORD=
DB_SCHEMA=dbo
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true
DB_CONNECTION_TIMEOUT_MS=30000
DB_REQUEST_TIMEOUT_MS=120000
DB_IMPORT_CHUNK_SIZE=1000
```

Ghi chú:

- `BID_CLOSE_DATE_TO=now`: dùng thời điểm chạy job, phù hợp chạy mỗi ngày.
- `MERGE_MODE=incremental`: giữ dữ liệu cũ trong `filtered.ndjson` và thêm record mới lên đầu.
- `SCAN_EARLY_EXIT_ON_EXISTING=true`: bulk có thể dừng sớm khi gặp record đã có.
- `ADAPTIVE_CONCURRENCY=true`: Luồng 3 tự tăng/giảm concurrency trong trần cấu hình khi không bật dồn slot nhóm rảnh.
- `ADAPTIVE_STABLE_SUCCESSES=25`: sau số request ổn định này, scheduler tăng nhẹ concurrency nếu còn dưới trần.
- `ADAPTIVE_SHORT_COOLDOWN_MS=60000`: cooldown lần đầu dùng nghỉ ngắn; nếu lỗi tiếp diễn mới dùng cooldown dài của từng luồng.
- `DETAIL_FORCE_REFRESH=false`: detail dùng lại gzip hợp lệ đã có và chỉ tải record mới/thiếu/hỏng.
- `DETAIL_GROUP_PARALLELISM=2`: chạy tối đa 2 nhóm detail cùng lúc trong script đơn để tránh đẩy quá nhiều request qua proxy.
- `DETAIL_CONCURRENCY_PER_GROUP=2`: mỗi nhóm khởi đầu tối đa 2 request song song.
- `DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY=true`: khi nhóm nhỏ xong, slot rảnh được dồn cho nhóm còn nhiều record; detail chính dồn sang `ttc-ldt`, contractor-result dồn sang `detail`, tổng vẫn không vượt `DETAIL_GROUP_PARALLELISM * DETAIL_CONCURRENCY_PER_GROUP`.
- `DETAIL_REQUEST_DELAY_MS=250`: giãn nhịp gọi endpoint detail và contractor-result để giảm nguy cơ bị chặn.
- `DETAIL_CONTRACTOR_RESULT_ENABLED=true`: sau detail hiện tại, Luồng 3 tải thêm contractor-result cho kết quả nhà thầu.
- `DETAIL_CONTRACTOR_RESULT_REQUIRED=false`: nếu endpoint mới lỗi sau retry, Luồng 3 vẫn giữ detail chính và ghi lỗi trong raw/manifest.
- `CONTRACT_PO_PIPELINE_ENABLED=true`: giữ bật Luồng 4 Contract PO dạng pipeline.
- `CONTRACT_PO_SOURCE_MODE=filtered-list-discovery`: Luồng 4 đọc `filtered.ndjson`, gọi list theo `notifyNo`, bỏ response rỗng và đẩy contract có dữ liệu sang detail queue.
- `CONTRACT_PO_CONCURRENCY=4` và `CONTRACT_PO_REQUEST_DELAY_MS=150`: cấu hình mặc định dùng chung nếu không tách list/detail.
- `CONTRACT_PO_LIST_CONCURRENCY=4` và `CONTRACT_PO_LIST_REQUEST_DELAY_MS=150`: nhóm worker gọi `list-contract-for-po`.
- `CONTRACT_PO_DETAIL_CONCURRENCY=4` và `CONTRACT_PO_DETAIL_REQUEST_DELAY_MS=150`: nhóm worker gọi `detail-by-id-for-po`.
- `CONTRACT_PO_MAX_ATTEMPTS=8`, `CONTRACT_PO_COOLDOWN_EVERY_FAILURES=5`, `CONTRACT_PO_COOLDOWN_MS=90000`: retry đủ để vượt lỗi mạng ngắn, nhưng không giữ task quá lâu khi endpoint/proxy nghẽn.
- `HSMT_CONCURRENCY_PER_GROUP=4` và `HSMT_REQUEST_DELAY_MS=150`: Luồng 5 tăng số request HSMT song song trong một batch detail-ready.
- `HSMT_FILE_DOWNLOAD_CONCURRENCY=4` và `HSMT_FILE_DOWNLOAD_DELAY_MS=100`: Luồng 5.2 tải 4 file binary đồng thời.
- `HSMT_FILE_DOWNLOAD_TIMEOUT_MS=30000`, `HSMT_FILE_DOWNLOAD_RETRY_DELAY_MS=5000`, `HSMT_FILE_DOWNLOAD_MAX_ATTEMPTS=3`: file lỗi timeout nhanh và nhường slot, tránh một file hỏng kéo cả chunk nhiều phút.

## Tối Ưu Gzip

- Hệ thống ưu tiên lưu `.gz` khi response từ server có `content-encoding: gzip`.
- Nếu endpoint trả JSON object/array hợp lệ nhưng không có gzip header, job tự nén JSON đó thành `.gz` để giữ cấu trúc lưu trữ nhất quán.
- Nếu endpoint trả HTML bị chặn, text không phải JSON, hoặc JSON primitive không đúng shape, job vẫn đánh dấu retryable error và không lưu `.gz`.
- Luồng 2 và Luồng 3 decode JSON từ response gzip để tạo NDJSON crawl/raw ngay trong job.
- Luồng 4 tải list discovery từ `filtered.ndjson`, lưu list `.gz`/raw/clean NDJSON ở `04-ho-so/list` và đẩy contract có dữ liệu sang detail queue ngay.
- Luồng 4 tải detail raw gzip xuống file trước, rồi mới giải nén/parse từ file để giảm việc giữ đồng thời raw buffer và decoded buffer trong RAM.
- Với `filtered-list-discovery`, Luồng 4 chạy pipeline list/detail: list và detail có thể cùng chạy; trần nhanh hiện tại là `4` request list và `4` request detail.
- Adaptive concurrency chỉ thay đổi tốc độ trong phạm vi trần `.env`; nó không vượt quá `DETAIL_CONCURRENCY_PER_GROUP`. Pha detail Contract PO dùng số worker cố định theo `CONTRACT_PO_DETAIL_CONCURRENCY`.

## Cấu Trúc Code

Các thư mục chính được giữ theo boundary để tránh trộn trách nhiệm:

- `src/config`: cấu hình và chuẩn hóa `.env`, không chứa logic crawl/import.
- `src/auth`: lấy token/cookie và lưu runtime credential.
- `src/scan`: gateway/client tới hệ thống nguồn, tải gzip, giải nén record và ghi NDJSON.
- `src/microservices`: orchestration RabbitMQ/Redis/Docker streaming, không chứa mapper SQL.
- `src/db`: mapper nghiệp vụ, schema SQL Server và import DB.
- `src/logging`: log file, flow context, terminal progress.
- `src/data`: runtime artifact đã `.gitignore`, không phải source module nghiệp vụ.

- `src/config/appConfig.js`: đọc và chuẩn hóa `.env`.
- `src/auth/getRuntimeToken.js`: lấy token/cookie.
- `src/scan/fetchBulkGzip.js`: scan smart-search gzip, ghi một raw NDJSON tổng hợp cho các page, tạo clean metadata và chia input detail.
- `src/scan/contractPoSource.js`: helper nguồn Contract PO cho các chế độ mở rộng; mặc định Luồng 4 đọc trực tiếp `filtered.ndjson`.
- `src/scan/fetchDetailGzip.js`: tải detail gzip và ghi raw detail NDJSON theo group.
- `src/scan/detailContractorResultFetcher.js`: tải contractor-result gzip bổ sung cho Luồng 3, ghi raw riêng theo group.
- `src/scan/fetchHoSoGzip.js`: chạy pipeline Contract PO `filtered.ndjson -> list-contract-for-po -> detail-by-id-for-po`, ghi raw/clean Contract PO NDJSON.
- `src/scan/extractHoSoGzip.js`: recovery offline, giải nén Contract PO `.gz` đã tải sang raw/clean NDJSON.
- `src/scan/detailApiGroups.js`: map `bidForm` sang 3 nhóm API.
- `src/scan/gzipSupport.js`: helper HTTP/gzip/concurrency/ghi file dùng chung, gồm reader/writer NDJSON và fallback JSON cũ.
- `src/microservices/streamingBulkPublisher.js`: publish task streaming từ smart-search, merge incremental `filtered.ndjson` và tránh publish task trùng khi chạy lại.
- `src/microservices/streamingWorker.js`: worker chung cho detail, contractor-result, hoso và hsmt.
- `src/microservices/rabbitMqClient.js`: adapter RabbitMQ, khai báo queue/routing key.
- `src/microservices/runtimeTokenStore.js`: adapter Redis token chung.
- `src/db/setupDatabase.js`: tạo database/schema/bảng nghiệp vụ.
- `src/db/procurementSchema.js`: khai báo schema bảng nghiệp vụ.
- `src/db/procurementDbMapper.js`: mapper từ metadata/detail crawl sang bảng nghiệp vụ.
- `src/db/procurementFieldMapping.js`: cấu hình field và alias.
- `src/db/contractPoCrawlMapper.js`: normalize raw Contract PO trước khi import.
- `src/db/importProcurementCrawlGroup.js`: import NDJSON crawl vào SQL Server.
- `src/db/importContractPoRecords.js`: map/import Hồ Sơ Contract PO vào SQL Server.
- `src/db/sqlServerPool.js`: tạo connection pool `mssql`.
- `src/logging/flowLogContext.js`: khai báo metadata chuẩn cho Luồng 1-8 và các subflow 4.1, 5.1, 5.2.
- `src/logging/jobLogFile.js`: ghi log runtime cho từng job và gắn metadata luồng vào dòng `RESULT`.

## Kiểm Tra Sau Import

Sau khi import, cần kiểm tra:

- Số dòng từng bảng nghiệp vụ.
- `ThongTinGoiThau.goiThauId` không được là `"Không có dữ liệu"`.
- Các bảng con như `LoThau`, `ThongTinChaoGia`, `KetQuaChaoGiaTrucTuyen`, `ThongTinHangHoa` có dữ liệu đúng nhóm.
- Rule `"Không có dữ liệu"`, `NULL`, `""` được giữ đúng theo kiểu cột.

## Dọn Runtime Data

Nếu muốn crawl lại từ đầu hoàn toàn, xóa dữ liệu runtime trong:

```text
src/data/json/
src/data/log/
```

Với Docker streaming, có thể xóa thêm volume/container runtime nếu đang dùng volume Docker. Database cũng cần rỗng hoặc tạo database mới nếu muốn import lại từ đầu bằng `db:import:procurement`.

Sau đó chạy lại đúng thứ tự local:

```powershell
npm run auth:token
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run scan:gzip:hoso
npm run scan:gzip:hsmt
npm run db:setup
npm run db:import:procurement -- all
npm run db:import:contract-po
```
