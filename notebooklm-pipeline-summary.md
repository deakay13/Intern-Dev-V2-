# Tong hop pipeline microservices streaming cho NotebookLM

Nguon tom tat: `microservices-pipeline-diagram.html`.

Tai lieu nay dien giai lai noi dung trong file HTML thanh Markdown thuan de NotebookLM doc, lap chi muc va trich dan de hon. He thong duoc mo ta la mot pipeline Node.js ESM dung de crawl, xu ly va import du lieu dau thau cong khai. Pipeline uu tien tinh dung, kha nang chay lai an toan, luu vet ro rang va tranh tao du lieu trung lap.

## 1. Muc dich tong the

Pipeline co nhiem vu lay du lieu tu portal dau thau, ghi du lieu raw/crawl ra filesystem, tach thanh NDJSON theo tung nhom nghiep vu, tai them cac tai lieu ky thuat khi can, sau do import vao SQL Server.

He thong duoc thiet ke theo huong microservices streaming:

- Luong auth lay token/cookie mot lan va chia se cho cac worker.
- Luong smart-search crawl danh sach goi thau va publish task vao RabbitMQ.
- Cac worker detail, contractor-result, hoso va HSMT consume task song song.
- Du lieu goc tu API duoc giu duoi dang `.gz` khi server tra gzip.
- Du lieu record da giai nen va xu ly duoc ghi bang NDJSON.
- Mapper khong sinh file mapped JSON lon; mapper chay trong buoc import DB.
- DB setup/import chi chay sau cac buoc crawl va extract can thiet.
- Cleanup gzip chi chay sau khi import DB thanh cong.

Hai lenh van hanh chinh:

```bash
npm run pipeline:full
```

Lenh nay chay toan bo tu Luong 1 den Luong 8: auth/token, streaming crawl 1-5.2, setup DB, import DB procurement, import DB Contract PO, sau do cleanup gzip.

```bash
npm run services:streaming
```

Lenh nay chi chay phan crawl streaming tu Luong 1 den Luong 5.2.

## 2. Ha tang runtime

### 2.1 Docker runtime

Pipeline chay voi cac thanh phan ha tang chinh:

- RabbitMQ de dieu phoi task giua bulk publisher va worker.
- Redis de luu runtime token dung chung.
- Shared volume `./src/data:/app/src/data` de luu gzip, NDJSON, manifest, file tai ve va log.
- SQL Server la dich import du lieu nghiep vu.

### 2.2 RabbitMQ

RabbitMQ dung exchange:

```text
msc.pipeline
```

Queue chinh:

```text
detail-tasks
contractor-result-tasks
hoso-tasks
hsmt-tasks
```

Luong 2 publish task vao `detail-tasks`, `contractor-result-tasks` va `hoso-tasks`. Luong 3.1 detail sau khi co du lieu detail se gom batch va publish tiep task HSMT vao `hsmt-tasks`.

RabbitMQ co prefetch de kiem soat toc do worker. Mac dinh ghi trong so do la prefetch 3, rieng tung worker co cau hinh rieng: detail/contractor prefetch 3, hoso prefetch 4, HSMT prefetch 2.

### 2.3 Redis

Redis luu token dung chung tai key:

```text
auth:runtime-token:current
```

TTL mac dinh:

```text
3600s
```

Tat ca worker doc token tu Redis. Neu Redis khong doc duoc hoac chay local, worker fallback ve file:

```text
src/data/json/01-auth/runtime-token.json
```

## 3. Ban do luong end-to-end

Thu tu thuc te cua `pipeline:full`:

```text
auth/token + streaming 1-5.2
-> db:setup
-> db:import:procurement
-> db:import:contract-po
-> data:cleanup:gzip
```

Neu mot buoc fail, cac buoc sau khong chay. Vi vay gzip chi bi xoa khi import DB da thanh cong.

## 4. Luong 1 - Auth

Luong 1 lay token, cookie va header tu portal.

Script:

```bash
npm run auth:token:redis
```

Input:

```text
Portal session/cookie/header
```

Output:

```text
Redis token dung chung
src/data/json/01-auth/runtime-token.json
```

Dieu kien thanh cong: co token/cookie hop le va ghi Redis thanh cong. Sau do Luong 2 va cac worker co the dung chung token nay.

Y nghia kien truc: auth duoc tach rieng de tranh moi worker tu lay session rieng. Dieu nay giup giam loi xac thuc, giam request thua va giu hanh vi crawl on dinh hon.

## 5. Luong 2 - Smart-search bulk publisher

Luong 2 crawl danh sach goi thau theo page.

Script:

```bash
stream:bulk
```

Input:

- Runtime token.
- Page range.
- Cau hinh query.

Output:

```text
src/data/json/02-smart-search/gzip/page-xxxx.gz
src/data/json/02-smart-search/raw/smart-search-pages.raw.ndjson
src/data/json/02-smart-search/clean/filtered.ndjson
src/data/json/02-smart-search/clean/detail-input/*.ndjson
```

Queue duoc publish:

```text
task.detail -> detail-tasks
task.contractor-result -> contractor-result-tasks
task.hoso -> hoso-tasks
```

Luong 2 co trach nhiem phat hien record moi hoac record da cap nhat. Neu record cu khong doi thi skip, khong publish lai task.

Tin hieu phat hien thay doi:

- Khoa record: `id` hoac `notifyId`.
- Version nguon: `notifyVersion`, duoc chuan hoa thanh `sourceChangeVersion`.
- Thoi gian cap nhat: `publicDateKqlcnt`, `publicDateKqmt`, `decisionDate`, `publicDate`, `originalPublicDate`.
- Hash noi dung: `sourceChangeHash`.

Quy tac:

- Chua co key trong `filtered.ndjson` thi la record moi.
- Cung key nhung version lon hon thi la record cap nhat.
- Cung key nhung thoi gian nguon moi hon thi publish lai.
- Version/time khong doi nhung hash whitelist doi thi van coi la cap nhat.
- `SCAN_EARLY_EXIT_ON_EXISTING=true` chi dung som khi gap record da ton tai va khong thay doi.

Y nghia kien truc: Luong 2 la cong vao cua pipeline. No khong chi tai du lieu, ma con quyet dinh record nao can xu ly tiep. Dieu nay giup giam tai cho cac endpoint detail, HSMT va Contract PO.

## 6. Luong 3.1 - Detail worker

Luong 3.1 consume queue:

```text
detail-tasks
```

Script:

```bash
stream:worker:detail
```

Input:

- `detail-tasks` tu Luong 2.
- Token dung chung tu Redis hoac fallback file.

Output:

```text
src/data/json/03-detail/gzip/{group}/{notifyNo}.gz
src/data/json/03-detail/raw/{group}.ndjson
```

Luong 3.1 con gom batch HSMT:

```text
STREAMING_DETAIL_HSMT_BATCH_SIZE=100
```

Khi co du batch detail-ready, worker publish sang Luong 5 HSMT.

Chong trung:

- Chong trung theo gzip/detail output cua tung `notifyNo`.
- Neu `DETAIL_FORCE_REFRESH=false`, gzip hop le da co se duoc skip.
- Chi tai lai file thieu, hong hoac khi bat force refresh.

Y nghia kien truc: Detail worker tao du lieu sau hon tu metadata smart-search va la nguon dau vao chinh de HSMT worker chay tiep.

## 7. Luong 3.2 - Contractor-result worker

Luong 3.2 consume queue:

```text
contractor-result-tasks
```

Script:

```bash
stream:worker:contractor-result
```

Output:

```text
src/data/json/03-detail/contractor-result/gzip/{group}/*.gz
src/data/json/03-detail/contractor-result/raw/{group}.ndjson
```

Luong nay chay song song voi detail va khong chan HSMT.

Chong trung:

- Tuong tu detail nhung o nhanh contractor-result.
- Neu `DETAIL_CONTRACTOR_RESULT_FORCE_REFRESH=false`, du lieu da co khong tai lai.
- Mapper van co the dung du lieu cu neu record cha duoc publish lai.

Y nghia kien truc: Ket qua nha thau co the cham hoac loi rieng, nen duoc tach thanh worker rieng de khong lam nghen detail va HSMT.

## 8. Luong 4 - Contract PO / ho so hop dong

Luong 4 consume queue:

```text
hoso-tasks
```

Script:

```bash
stream:worker:hoso
```

Input:

- `hoso-tasks`.
- `filtered.ndjson`.
- Contract PO source NDJSON.

Luong nay goi hai nhom endpoint:

- `list-contract-for-po`.
- `detail-by-id-for-po`.

Output:

```text
src/data/json/04-ho-so/list/*.ndjson
src/data/json/04-ho-so/detail/*.ndjson
src/data/json/04-ho-so/**/gzip/*.gz
```

Neu list co contract thi goi detail. Du lieu hop dong duoc import o Luong 8.

Chong trung:

- Chong trung theo contract/goi thau va key import DB.
- Neu `CONTRACT_PO_FORCE_REFRESH=false`, gzip/list/detail hop le duoc dung lai.
- DB import bo qua hoac update hop dong trung theo key nghiep vu.

Y nghia kien truc: Contract PO duoc tach thanh nhanh rieng vi co endpoint va mapping rieng, nhung van lien ket ve goi thau trung tam.

## 9. Luong 5 - HSMT worker

Luong 5 consume batch HSMT tu Luong 3.1.

Script:

```bash
stream:worker:hsmt
```

Input:

- Batch HSMT tu Luong 3.1.
- Raw detail rut gon.

Output:

```text
src/data/json/05-hsmt/gzip/{group}/{notifyNo}.gz
src/data/json/05-hsmt/raw/*.ndjson
src/data/json/05-hsmt/clean/*.ndjson
```

Luong 5 khong phai cho Luong 4. Khi batch HSMT xu ly xong thi co the chay Luong 5.1.

Chong trung:

- Chong trung theo nhom HSMT va `notifyNo`.
- Neu `HSMT_FORCE_REFRESH=false`, gzip HSMT hop le duoc skip.
- Record cap nhat van co the tao lai manifest/NDJSON khi extract.

Y nghia kien truc: HSMT chua cac du lieu sau nhu `formValue`, cac yeu cau ky thuat va thong tin file can tai.

## 10. Luong 5.1 - Extract HSMT offline

Script:

```bash
scan:gzip:hsmt:extract
```

Input:

```text
src/data/json/05-hsmt/gzip/**/*.gz
```

Output:

```text
src/data/json/05-hsmt/extracted/{group}.ndjson
```

Luong 5.1 khong goi web lai. No chi doc gzip HSMT da co, giai nen va tao NDJSON extracted. Neu can, luong nay co the rebuild raw/clean.

Y nghia kien truc: Khi can sua parser hoac rebuild du lieu HSMT, co the xu ly offline ma khong tang tai cho portal nguon.

## 11. Luong 5.2 - File yeu cau ky thuat HSMT

Script:

```bash
scan:gzip:hsmt:files
```

Input:

```text
src/data/json/05-hsmt/extracted/*.ndjson
```

Luong nay doc `bidoInvBiddingDTO.formValue`, loc file yeu cau ky thuat, ghi danh sach file va tai file bang `fileId`.

Output:

```text
src/data/json/05-hsmt/files/technical-requirement-files.ndjson
src/data/json/05-hsmt/files/chunks/technical-requirement-file-chunks.ndjson
src/data/json/05-hsmt/files/download/{group}/{notifyNo}__{fileName}__{fileId}.{ext}
src/data/json/05-hsmt/files/technical-requirement-files-manifest.json
```

Loai file tai ve:

```text
PDF
DOCX
RAR
ZIP
```

Chong trung:

- Chong trung theo `notifyNo` va `fileId` trong ten file.
- Neu `HSMT_FILE_DOWNLOAD_FORCE_REFRESH=false`, file da ton tai va size lon hon 0 duoc skip.
- File thieu hoac hong moi tai lai.

Y nghia kien truc: DB chi luu metadata/path, khong luu binary. File that duoc giu trong filesystem.

## 12. Luong 6 - Mapper

Luong 6 la mapper noi bo trong DB import.

Script trong so do:

```text
internal mapper
```

Input:

```text
NDJSON crawl/raw tu Luong 2, 3, 4, 5
```

Output:

```text
SQL row in-memory
```

Mapper khong sinh mapped JSON lon. Viec map chi dien ra trong DB import va chi chon cac cot DB can thiet.

Y nghia kien truc: Giam du lieu trung gian, tranh tao file lon, giu ranh gioi ro giua raw crawl va SQL mapping.

## 13. Luong 7 - DB setup

Script:

```bash
db:setup
```

Input:

```text
DB_* config
```

Output:

- Database neu thieu.
- Schema neu thieu.
- Table neu thieu.
- Foreign key neu thieu.
- Index neu thieu.

Neu setup loi schema thi pipeline dung va khong import.

Y nghia kien truc: Buoc setup dam bao SQL Server co cau truc dung truoc khi nhan du lieu.

## 14. Luong 8 - DB import

Scripts:

```bash
db:import:procurement
db:import:contract-po
```

Input:

- NDJSON da crawl.
- Schema DB da setup.

Output:

- Du lieu nghiep vu trong SQL Server.
- Log ket qua import.

Import dung key nghiep vu de insert, update hoac skip du lieu trung. Neu import thanh cong moi chay:

```bash
data:cleanup:gzip
```

Y nghia kien truc: DB import la buoc chuyen tu raw/clean NDJSON sang model quan he. No la noi chiu trach nhiem mapping, dedupe va rang buoc FK.

## 15. Luong 8.1 - Cleanup gzip

Script:

```bash
data:cleanup:gzip
```

Co the kiem tra truoc bang:

```bash
data:cleanup:gzip:dry-run
```

Buoc nay chi xoa file:

```text
*.gz
```

Khong xoa:

- NDJSON raw.
- NDJSON clean.
- NDJSON extracted.
- File PDF/DOCX/RAR/ZIP da tai.

Ly do: DB chi luu metadata/path, khong luu binary. Neu xoa file tai ve thi mat tai lieu thuc te.

## 16. Cau truc thu muc runtime trong src/data

Root runtime:

```text
src/data/
```

Trong Docker, folder nay duoc mount thanh shared volume:

```text
./src/data:/app/src/data
```

Cau truc chinh:

```text
src/data/
├─ json/
│  ├─ 00-scheduler/
│  ├─ 01-auth/
│  │  └─ runtime-token.json
│  ├─ 02-smart-search/
│  │  ├─ gzip/page-xxxx.gz
│  │  ├─ raw/smart-search-pages.raw.ndjson
│  │  ├─ clean/filtered.ndjson
│  │  ├─ clean/detail-input/*.ndjson
│  │  ├─ contract-search/
│  │  └─ contract-list/
│  ├─ 03-detail/
│  │  ├─ gzip/{group}/{notifyNo}.gz
│  │  ├─ raw/{group}.ndjson
│  │  └─ contractor-result/
│  ├─ 04-ho-so/
│  │  ├─ list/gzip, list/raw, list/clean
│  │  ├─ detail/gzip, detail/raw, detail/clean
│  │  └─ manifest.json, extract-manifest.json
│  └─ 05-hsmt/
│     ├─ gzip/{group}/{notifyNo}.gz
│     ├─ raw/*.ndjson, clean/*.ndjson
│     ├─ extracted/{group}.ndjson
│     └─ files/
│        ├─ technical-requirement-files.ndjson
│        ├─ chunks/technical-requirement-file-chunks.ndjson
│        ├─ download/{group}/
│        └─ technical-requirement-files-manifest.json
└─ log/
   └─ *.log
```

Y nghia cac folder:

- `00-scheduler`: lock file cua scheduler va log-cleanup scheduler.
- `01-auth`: token/cookie/header fallback.
- `02-smart-search`: output smart-search, page gzip, raw page, filtered records, input detail.
- `03-detail`: output detail va contractor-result.
- `04-ho-so`: output Contract PO list/detail.
- `05-hsmt`: output HSMT, extracted data va file ky thuat tai ve.
- `log`: log ben vung cua job, scheduler va cleanup.

## 17. Quy tac gzip sang NDJSON

Quy tac du lieu:

- Raw response tu API duoc giu bang `.gz` neu server tra gzip that.
- Du lieu record sau giai nen duoc ghi bang `.ndjson`.
- Token, manifest va summary van la `.json` vi day la metadata object, khong phai record stream.

Bang tom tat:

| Loai du lieu | Gzip goc | Output chinh |
| --- | --- | --- |
| Smart-search | `02-smart-search/gzip/*.gz` | `filtered.ndjson`, `detail-input/*.ndjson` |
| Detail | `03-detail/gzip/**.gz` | `03-detail/raw/*.ndjson` |
| Contractor-result | `03-detail/contractor-result/gzip/**.gz` | `contractor-result/raw/*.ndjson` |
| Contract PO | `04-ho-so/**/gzip/*.gz` | `contract-po-list.*.ndjson`, `contract-po-detail.*.ndjson` |
| HSMT | `05-hsmt/gzip/**/*.gz` | `raw/*.ndjson`, `clean/*.ndjson`, `extracted/*.ndjson` |
| Manifest/token/summary | khong phu hop | giu `.json` |

Y nghia: NDJSON cho phep doc stream tung dong, phu hop voi file lon va import DB ma khong can load toan bo JSON vao RAM.

## 18. Cau hinh toc do chinh

| Luong | Concurrency | Delay / prefetch |
| --- | --- | --- |
| 2 smart-search | `CONCURRENCY=10` | Khong co delay rieng |
| 3.1 detail | `2 nhom x 2 request` | `DETAIL_REQUEST_DELAY_MS=250`, prefetch `3` |
| 3.2 contractor-result | `2 nhom x 2 request` | `DETAIL_REQUEST_DELAY_MS=250`, prefetch `3` |
| 4 Contract PO list | `4 request` | `150ms`, prefetch `4` |
| 4 Contract PO detail | `4 request` | `150ms` |
| 5 HSMT | `4 request/group` | `150ms`, prefetch `2` |
| 5.2 file download | `4 request` | `100ms`, timeout `30000ms`, retry `3` lan |

Y nghia: moi luong co toc do rieng de can bang giua toc do crawl va rui ro bi endpoint nguon block/timeout.

## 19. Idempotency va chong trung

Quy tac chung: Luong 2 duoc phep publish lai record cap nhat de khong bo sot du lieu moi. Cac luong con phai idempotent: da co thi skip, thieu/hong thi tai, DB da co thi update hoac skip theo key.

Chi tiet:

- Luong 2 chong trung o muc record/goi thau bang `id`/`notifyId`, version, thoi gian va hash.
- Luong 3.1 detail chong trung theo gzip/detail output cua tung `notifyNo`.
- Luong 3.2 contractor-result chong trung tuong tu detail.
- Luong 4 Contract PO chong trung theo contract/goi thau va key import DB.
- Luong 5 HSMT chong trung theo nhom HSMT va `notifyNo`.
- Luong 5.2 file chong trung theo `notifyNo` va `fileId`.
- Luong 6/7/8 DB chong trung bang mapper, key nghiep vu, FK va quy tac import.

Neu muon ep thay the du lieu con cung key, bat bien `*_FORCE_REFRESH=true` cho dung luong.

## 20. Scheduler va CronJob

Scheduler co script:

```bash
npm run scheduler:start
npm run scheduler:run-now
```

Cau hinh:

```text
SCHEDULER_ENABLED
SCHEDULER_CRON
SCHEDULER_TIMEZONE
SCHEDULER_COMMAND
```

Mac dinh cron:

```text
0 1 * * *
```

Nghia la chay luc 01:00 hang ngay theo gio Viet Nam.

Scheduler mac dinh goi:

```bash
npm run pipeline:full
```

Cron dọn log:

```bash
npm run log:cleanup:scheduler
npm run log:cleanup:run-now
```

Mac dinh:

```text
LOG_CLEANUP_CRON=0 0 * * *
LOG_RETENTION_DAYS=14
LOG_CLEANUP_DRY_RUN=false
```

Nghia la don log luc 00:00 hang ngay, truoc pipeline 01:00.

Scheduler co lock file:

```text
SCHEDULER_LOCK_FILE
```

Stale lock mac dinh:

```text
86400000ms
```

Neu den lich nhung run cu chua xong, scheduler ghi log skipped va khong mo phien moi.

## 21. Log va terminal progress

Moi luong co log rieng:

| Luong | Log file |
| --- | --- |
| 1 Auth | `auth-token-redis-*.log`, `auth-token-*.log` |
| 2 Bulk | `streaming-bulk-publisher-*.log` |
| 3.1 Detail | `streaming-detail-worker-*.log` |
| 3.2 Contractor-result | `streaming-contractorResult-worker-*.log` |
| 4 Ho-so | `streaming-hoso-worker-*.log` |
| 5 HSMT | `streaming-hsmt-worker-*.log` |
| 5.1 HSMT Extract | `hsmt-extract-offline-*.log` |
| 5.2 HSMT Files | `hsmt-technical-file-download-*.log` |
| 0.1 Log cleanup | `log-cleanup-*.log` |

Log co cac muc:

```text
INFO
WARN
ERROR
RESULT
```

Vi du terminal progress:

```text
[detail worker] running processed=1000/9998 success=1000 skipped=0 failed=0 hsmtBatches=10
```

Vi du RESULT:

```text
RESULT job result {"status":"success","workerType":"detail","counters":{"processed":9998,"succeeded":9998,"skipped":0,"failed":0}}
```

Y nghia: terminal dung de theo doi realtime, log file dung de luu bang chung ben vung va debug sau khi job ket thuc.

## 22. Xu ly loi va retry

Mot so tinh huong loi duoc HTML mo ta:

- Redis chua co token: worker fallback ve file token.
- HTTP timeout hoac `ECONNRESET`: danh dau retryable.
- Proxy timeout lap lai: proxy bi dua vao cooldown.
- Nhieu tin hieu block/network: cooldown theo cau hinh tung luong.
- Response khong phai gzip: neu body la JSON object/array hop le thi tu nen thanh gzip; neu la HTML/text/JSON sai shape thi retry/fail.
- Task fail sau max attempt: ghi failed counter, worker van ack message de khong ket queue.
- Nhan `done` som: worker khong thoat ngay, doi `processed >= expectedTasks`.
- DB thieu FK/identity: import dung trong transaction va ghi loi cu the bang/cot.

Y nghia: pipeline uu tien khong ket queue, khong nuot loi im lang va co log du de truy vet.

## 23. Logic khi thanh cong

Dieu kien thanh cong theo tung diem:

- Auth: co token/cookie va ghi Redis thanh cong.
- Bulk: tai du page hoac dung som hop le, tao `filtered.ndjson`.
- Detail: task detail khong failed va gzip hop le.
- Contractor-result: task contractor-result khong failed.
- Ho-so: list/detail Contract PO retry het va khong con failed.
- HSMT: batch xu ly du record va `failed=0`.
- DB: NDJSON crawl doc duoc, schema ton tai, insert/update khong loi FK.

Khi thanh cong, du lieu duoc chuyen tiep sang buoc sau. Rieng gzip cleanup chi chay sau DB import thanh cong.

## 24. Database dich

Database dich la SQL Server voi bang trung tam:

```text
ThongTinGoiThau
```

### 24.1 Bang dimension

```text
ChuDauTu
BenMoiThau
NhaThau
```

Y nghia:

- `ChuDauTu` luu danh muc chu dau tu.
- `BenMoiThau` luu danh muc ben moi thau.
- `NhaThau` luu danh muc nha thau.

Ba bang nay duoc tham chieu boi `ThongTinGoiThau`.

### 24.2 Bang goi thau va thong bao

```text
ThongTinGoiThau
ThongBaoMoiThau
ThongTinChung
```

Quan he:

- `ThongTinGoiThau` la bang trung tam.
- `ThongBaoMoiThau` FK ve `ThongTinGoiThau`.
- `ThongTinChung` FK ve `ThongBaoMoiThau`.

### 24.3 Bang con cua thong tin chung

```text
ThongTinCoBan
ThongTinChungKHLCNT
ThongTinDuThau
ThongTinQuyetDinhPheDuyet
ThongTinHangHoa
ThongTinChaoGia
LoThau
```

Y nghia:

- `ThongTinCoBan`: thong tin co ban cua thong bao/goi thau.
- `ThongTinChungKHLCNT`: ke hoach lua chon nha thau.
- `ThongTinDuThau`: dong/mở thau, hieu luc, bao dam du thau.
- `ThongTinHangHoa`: hang hoa va thong so ky thuat.
- `LoThau`: phan/lo cua goi thau nhieu phan.
- `ThongTinChaoGia`: thong tin chao gia truc tuyen.
- `ThongTinQuyetDinhPheDuyet`: quyet dinh phe duyet va file quyet dinh.

### 24.4 Bang ket qua

```text
KetQuaChaoGiaTrucTuyen
KetQuaLuaChonNhaThau
```

Hai bang nay FK ve `ThongTinGoiThau`.

### 24.5 Bang HSMT

```text
HoSoMoiThau
```

Bang nay FK ve `ThongBaoMoiThau`. No luu metadata, path file va `formValue` can thiet. Binary PDF/DOCX/RAR/ZIP khong duoc luu truc tiep trong DB.

### 24.6 Bang hop dong

```text
ThongTinChuYeuHopDong
ThongTinChiTietHopDong
```

Quan he:

- `ThongTinChuYeuHopDong` FK ve `ThongTinGoiThau`.
- `ThongTinChiTietHopDong` FK ve `ThongTinChuYeuHopDong`.

### 24.7 Bang dia diem

```text
DiaDiem
```

Bang nay FK ve `ThongTinGoiThau` va luu tinh/huyen/xa noi thuc hien goi thau.

### 24.8 Bang observability

```text
PipelineRunLog
PipelineStepLog
PipelineLogCleanup
```

Y nghia:

- `PipelineRunLog`: log tong hop tung lan chay.
- `PipelineStepLog`: log event/step chi tiet.
- `PipelineLogCleanup`: audit cac lan don log.

## 25. Mapping nguon sang DB

Mot so mapping tieu bieu:

- `investorCode` -> `ChuDauTu.MaChuDauTu`.
- `investorName` -> `ChuDauTu.TenChuDauTu`.
- `procuringEntityCode` -> `BenMoiThau.MaBenMoiThau`.
- `procuringEntityName` -> `BenMoiThau.TenBenMoiThau`.
- `contractorCode` hoac `winningCode` -> `NhaThau.MaDinhDanh`.
- `contractorName` hoac `winningContractorName` -> `NhaThau.TenNhaThau`.
- `id` hoac `notifyId` -> `ThongTinGoiThau.goiThauId`.
- `bidNo` -> `ThongTinGoiThau.MaGoiThau`.
- `bidName` -> `ThongTinGoiThau.TenGoiThau`.
- `statusForNotify` -> `ThongTinGoiThau.TrangThaiThongBao`.
- `notifyNo` -> `ThongTinCoBan.MaTBMT`.
- `originalPublicDate` hoac `publicDate` -> `ThongTinCoBan.NgayDangTaiThau`.
- `planNo`, `planName`, `projectName`, `planType` -> `ThongTinChungKHLCNT`.
- `bidCloseDate`, `bidOpenDate`, `bidValidityPeriod` -> `ThongTinDuThau`.
- `locations[].districtName`, `locations[].provName`, `locations[].wardName` -> `DiaDiem`.
- HSMT `chapterCode`, `formCode`, `formValue` -> `HoSoMoiThau`.
- File list co `fileId`, `fileName`, `fileType`, `downloadPath` -> metadata file trong `HoSoMoiThau`.
- Contract PO `contractCode`, `contractSignDate`, `status` -> `ThongTinChuYeuHopDong`.
- Contract PO `contractName`, `contractType`, `contractEffectiveDate`, `priceBefore`, `vatPrice`, `priceAfter` -> `ThongTinChiTietHopDong`.

## 26. Ghi chu van hanh

- `services:streaming` la duong Docker chinh cho crawl gzip streaming.
- Cac script `scan:gzip:*` van duoc giu de chay local, recovery offline, extract va tai file ky thuat.
- Cac lenh DB khong chay trong crawl gzip; chi chay khi can setup/import.
- Proxy Manager hien la cau hinh trong app qua `PROXY_POOL_*`, chua tach thanh container doc lap.
- Khi test toc do, khong chay song song duong local legacy va duong Docker streaming de tranh tang tai endpoint nguon va lam log kho danh gia.

## 27. Ket luan ngan gon

File HTML mo ta mot pipeline crawl/import du lieu dau thau theo kien truc streaming. Diem manh cua thiet ke la:

- Tach auth, crawl, worker, extract va DB import thanh cac buoc ro rang.
- Dung RabbitMQ de chay song song nhieu worker.
- Dung Redis de chia se token.
- Giu raw gzip de audit va recovery.
- Dung NDJSON de xu ly file lon hieu qua.
- Co incremental detection de chi xu ly record moi/cap nhat.
- Co idempotency de chay lai khong nhan ban du lieu.
- Co scheduler, lock, log cleanup va cleanup gzip sau import.
- Co database model quan he ro rang voi bang trung tam `ThongTinGoiThau`.

Noi cach khac, HTML nay la tai lieu kien truc va van hanh cho toan bo he thong microservices streaming pipeline: tu lay token, crawl metadata, crawl detail, lay hop dong, lay HSMT, tai file ky thuat, den import du lieu vao SQL Server.
