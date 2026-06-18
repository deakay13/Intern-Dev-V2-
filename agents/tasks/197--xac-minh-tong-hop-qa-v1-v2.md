# Báo cáo xác minh `tong_hop_qa_v1_v2.md` giữa V1 và V2

## Phạm vi

- File được kiểm chứng: `D:\Intern-Dev-V2-\tong_hop_qa_v1_v2.md`.
- Dự án V1: `D:\Intern-Dev`.
- Dự án V2: `D:\Intern-Dev-V2-`.
- Phương pháp: đọc trực tiếp mã nguồn, README, `package.json`, `docker-compose.yml`, cấu hình, test hiện có và một số báo cáo benchmark sẵn có trong `agents/tasks`.
- Không chạy pipeline thật hoặc website thật trong lần kiểm chứng này. Các kết luận hiệu năng chỉ được đánh giá theo bằng chứng trong mã nguồn/tài liệu/báo cáo có sẵn, không phải benchmark mới.

## Kết luận nhanh

| Nhóm nhận định | Kết luận | Luận chứng ngắn |
| --- | --- | --- |
| V1 là pipeline Node.js có cron, quét dữ liệu, ghi JSON, clean và import SQL Server | Đúng | V1 có `node-cron`, `runPipeline`, các bước harvest -> scan -> detail -> clean -> import DB. |
| V1 luôn lấy token bằng browser và chạy tuần tự toàn bộ | Đúng một phần | V1 có Puppeteer fallback, nhưng luồng harvest là cache-first; scan có concurrency. |
| OCR nằm trong cron chính của V1 và chặn toàn bộ luồng chính | Sai/thiếu chính xác | OCR/YCKT là job riêng; README nói không nằm trong cron chính. Job YCKT có cơ chế overlap download/OCR bằng queue nội bộ. |
| V2 là kiến trúc RabbitMQ/Redis/Docker worker, dùng HTTP/gzip/NDJSON/incremental | Đúng | V2 có `docker-compose`, RabbitMQ client, Redis token store, publisher/worker, gzip fetch, NDJSON và hash incremental. |
| V2 là microservice event-driven hoàn toàn | Đúng một phần | V2 có topology worker/service theo Docker và RabbitMQ, nhưng scheduler vẫn spawn command tuần tự; một số bước offline/import vẫn là script batch. |
| Hai bản giống nhau ở Node.js, SQL Server, nguồn dữ liệu | Đúng | Cả hai đều Node ESM và import SQL Server từ nguồn mua sắm công. |
| Hai bản thống nhất cách xử lý `Không có dữ liệu` | Sai một phần | V2 có quy tắc marker rõ; V1 chủ yếu normalize thiếu dữ liệu thành `null` hoặc chuỗi tùy mapper, không thống nhất cùng marker như V2. |
| V2 nhanh hơn, ít RAM hơn | Có cơ sở nhưng cần giới hạn | Mã V2 hỗ trợ gzip-to-file, NDJSON, incremental, RabbitMQ workers; báo cáo cũ có số cải thiện. Tuy nhiên các câu như "hàng ngàn gói/phút" chưa được chứng minh bằng benchmark trong file QA. |
| V2 có thể thêm OCR bằng worker riêng | Hợp lý | V2 hiện chưa có OCR. Thiết kế worker/queue riêng là hướng đúng, nhưng cần bổ sung idempotency, retry/dead-letter, giới hạn CPU/RAM, schema/logging và test. |
| Mô tả cron V2 | Đúng một phần | Scheduler có env, lock stale, spawn command; nhưng scheduler không tự "kéo token/import/cleanup" trực tiếp mà chạy command pipeline, các script con mới làm việc đó. |
| So sánh cron V1/V2 | Phần lớn đúng | V1 dùng `node-cron`; V2 dùng parser cron tự viết + `setInterval`. Cần bổ sung: V1 có cả in-memory guard và PID lock; V2 là file lock theo mtime, không phải distributed lock. |

## Chi tiết kiểm chứng Q1

### 1. Luồng V1

Nhận định trong file QA: V1 là phiên bản script/monolith, cron gọi một quy trình lớn: lấy token bằng browser, lấy JSON, clean JSON, import SQL, OCR chạy trong script lớn.

Kết luận: đúng một phần.

Bằng chứng đúng:

- `D:\Intern-Dev\package.json` có script `job`, `job:pipeline` và dependency `node-cron`, `mssql`, `puppeteer`, `puppeteer-extra`, `playwright`.
- `D:\Intern-Dev\src\jobs\runJob.js:1` import `node-cron`; `runScheduledPipeline` gọi `runPipeline`.
- `D:\Intern-Dev\src\pipeline\runPipeline.js:55-245` điều phối pipeline chính.
- Thứ tự chính trong `runPipeline` là:
  - harvest auth/token: `D:\Intern-Dev\src\pipeline\runPipeline.js:82-85`.
  - scan snapshot: `D:\Intern-Dev\src\pipeline\runPipeline.js:87-94`.
  - detail extraction: `D:\Intern-Dev\src\pipeline\runPipeline.js:99-205`.
  - contract extraction: `D:\Intern-Dev\src\pipeline\runPipeline.js:207-209`.
  - ghi `clean_data.json`: `D:\Intern-Dev\src\pipeline\runPipeline.js:211-216`.
  - import DB: `D:\Intern-Dev\src\pipeline\runPipeline.js:218-225`.
- README V1 mô tả cùng luồng: `D:\Intern-Dev\README.md:9-18`.

Điểm cần phản biện:

- Không chính xác khi nói V1 "lấy token bằng browser" như một bước bắt buộc mọi lần. `harvestTokens` là cache-first:
  - `D:\Intern-Dev\src\scan\harvester.js:222-267` kiểm tra auth cache, probe cached auth rồi mới fallback.
  - `D:\Intern-Dev\src\scan\harvester.js:269-292` mới là Puppeteer fallback.
- Không chính xác khi nói scan V1 hoàn toàn tuần tự. `scanPages` có batch concurrency:
  - `D:\Intern-Dev\src\scan\scanner.js:80-197` dùng batch và `Promise.all`.
- Không chính xác khi gộp OCR vào pipeline chính. V1 README nói rõ YCKT/OCR không nằm trong cron chính:
  - `D:\Intern-Dev\README.md:108-110` nêu HSMT/YCKT là pipeline riêng, không là một phần của cron chính.
  - `D:\Intern-Dev\src\pipeline\runPipeline.js` không import module OCR nào.
  - Test `D:\Intern-Dev\test\runPipeline.test.js:13-116` xác nhận order pipeline chính không có OCR.
- OCR của V1 không chỉ là "script tuần tự chặn cứng". Job YCKT có queue nội bộ và overlap:
  - `D:\Intern-Dev\src\jobs\runHsmtYcktJob.js:78-98` chạy download và OCR overlap khi `phase=all`.
  - `D:\Intern-Dev\src\scan\hsmt_yckt_download_ocr.js:249-336` tạo queue inspect/OCR.
  - `D:\Intern-Dev\src\scan\hsmt_yckt_download_ocr.js:430-448` download xong file PDF thì enqueue OCR và chờ queue idle.

Đánh giá: file QA nắm đúng "tính chất V1 là pipeline tập trung", nhưng phóng đại tính tuần tự và nhầm phạm vi OCR so với cron chính.

### 2. Luồng V2

Nhận định trong file QA: V2 là event-driven/microservices, Docker Compose, RabbitMQ, Redis, streaming publisher/workers, HTTP/gzip, NDJSON, direct DB import.

Kết luận: phần lớn đúng, nhưng cần diễn đạt chính xác hơn.

Bằng chứng đúng:

- `D:\Intern-Dev-V2-\package.json` có dependencies `amqplib`, `bottleneck`, `mssql`, `redis`, `undici`.
- `D:\Intern-Dev-V2-\docker-compose.yml:23-44` có `auth-redis-service` và `scheduler-service`.
- `D:\Intern-Dev-V2-\docker-compose.yml:46-89` có publisher và các worker `detail-worker-service`, `contractor-result-worker-service`, `hoso-worker-service`, `hsmt-worker-service`.
- `D:\Intern-Dev-V2-\docker-compose.yml:110-145` có RabbitMQ và Redis.
- `D:\Intern-Dev-V2-\src\microservices\rabbitMqClient.js:1-60` kết nối RabbitMQ, khai báo exchange/queue và publish durable JSON task.
- `D:\Intern-Dev-V2-\src\microservices\runtimeTokenStore.js:24-55` ghi/đọc runtime token qua Redis, fallback file.
- `D:\Intern-Dev-V2-\src\microservices\streamingBulkPublisher.js:200-277` đọc token Redis, connect RabbitMQ, fetch page, lọc new/updated, ghi NDJSON và publish task.
- `D:\Intern-Dev-V2-\src\microservices\streamingWorker.js:300-389` đọc token Redis, consume RabbitMQ, xử lý task và ack.
- `D:\Intern-Dev-V2-\src\scan\gzipSupport.js:8-9` dùng Bottleneck và undici; `D:\Intern-Dev-V2-\src\scan\gzipSupport.js:416-509` assert/stream gzip response.
- `D:\Intern-Dev-V2-\src\scan\fetchBulkGzip.js:288-305` tính hash nguồn; `D:\Intern-Dev-V2-\src\scan\fetchBulkGzip.js:549-604` merge incremental.

Điểm cần phản biện:

- "Microservices" nên hiểu là topology runtime bằng Docker worker và queue, không phải các bounded service độc lập hoàn toàn. Một số bước vẫn là script command:
  - `D:\Intern-Dev-V2-\src\microservices\runScheduledPipeline.js:68-75` chạy các step tuần tự bằng child process.
  - `D:\Intern-Dev-V2-\README.md:82-84` nói offline steps vẫn chạy riêng.
- Publisher không publish trực tiếp mọi loại task một cách ngang hàng. Detail worker còn phát sinh HSMT batch:
  - `D:\Intern-Dev-V2-\src\microservices\streamingBulkPublisher.js:111-134` publish detail/contractorResult/hoso tasks.
  - `D:\Intern-Dev-V2-\src\microservices\streamingWorker.js:248-269` detail worker flush HSMT batch.

Đánh giá: nhận định về V2 đúng ở hướng kiến trúc, nhưng nên tránh mô tả quá tuyệt đối.

### 3. Điểm giống nhau

Nhận định: cả hai dùng Node.js, cùng website nguồn, SQL Server, xử lý khóa ngoại và `Không có dữ liệu` thống nhất.

Kết luận: đúng với Node.js/SQL/nguồn dữ liệu; sai hoặc chưa đủ với phần `Không có dữ liệu`.

Bằng chứng đúng:

- V1 và V2 đều là Node.js ESM pipeline.
- Cả hai đều có dependency `mssql`.
- README hai dự án đều mô tả cùng domain dữ liệu mua sắm công.
- V1 có tạo khóa ngoại trong import:
  - `D:\Intern-Dev\src\db\cleanImporter.js:306-323`.
  - `D:\Intern-Dev\src\db\hsmtYcktImporter.js:128-147`.
- V2 có schema khóa ngoại:
  - `D:\Intern-Dev-V2-\src\db\procurementSchema.js:519-520`.

Điểm cần phản biện:

- V2 có quy tắc marker `"Không có dữ liệu"` rõ:
  - `D:\Intern-Dev-V2-\src\db\procurementDbMapper.js:180-210`.
  - `D:\Intern-Dev-V2-\src\db\importProcurementCrawlGroup.js:201-224`.
  - README V2 `D:\Intern-Dev-V2-\README.md:448-456`.
- V1 không thể kết luận "thống nhất" với V2 về marker này. V1 mapper/importer chủ yếu normalize thiếu dữ liệu thành `null` hoặc chuỗi theo kiểu cột:
  - `D:\Intern-Dev\src\db\cleanImporter.js:335-345`.
  - `D:\Intern-Dev\src\db\cleanMapper.js:314-338`.
  - `D:\Intern-Dev\src\db\cleanMapper.js:364-370`.

Đánh giá: nên sửa câu này thành "cả hai đều có xử lý khóa ngoại; V2 có chuẩn marker `Không có dữ liệu`, V1 không dùng cùng chuẩn cho mọi field".

### 4. Phụ thuộc công nghệ

Nhận định: V1 dùng Playwright/Puppeteer/MSSQL/node-cron/Python/7z/Tesseract/OCRmyPDF; V2 dùng undici/Bottleneck/amqplib/redis/mssql/Docker.

Kết luận: đúng một phần, cần phân loại dependency runtime và external tool.

Bằng chứng:

- V1 `package.json` có `node-cron`, `playwright`, `puppeteer`, `puppeteer-extra`, `mssql`.
- Mã V1 hiện dùng Puppeteer trong harvester:
  - `D:\Intern-Dev\src\scan\harvester.js:3`.
  - `D:\Intern-Dev\src\scan\harvester.js:274`.
- V1 README liệt kê external tools:
  - `D:\Intern-Dev\README.md:166-173`: 7-Zip, Tesseract, Ghostscript, OCRmyPDF, Python `pdfplumber`.
- V2 `package.json` có `undici`, `bottleneck`, `amqplib`, `redis`, `mssql`.
- V2 `docker-compose.yml` có Docker topology.

Điểm cần phản biện:

- Playwright tồn tại trong `package.json` V1 nhưng luồng harvester đang dùng Puppeteer. Nếu muốn luận chứng bằng code, nên nói "có dependency Playwright, nhưng code đang launch Puppeteer".
- Python/7z/Tesseract/OCRMyPDF là external runtime tools cho luồng YCKT/OCR, không phải dependency npm.
- V2 hiện không có OCR dependency:
  - Tìm trong V2 với các từ khóa `ocr`, `ocrmypdf`, `tesseract`, `python`, `7z`, `ghostscript` không có hit trong `src`, `test`, README, `package.json`, `docker-compose.yml`, `.env.example`.

## Chi tiết kiểm chứng hiệu năng và độ phù hợp

### 1. V2 có cơ sở nhanh hơn và tiết kiệm RAM hơn

Bằng chứng thiết kế:

- V2 fetch gzip ra file trước, giảm giữ payload lớn trong RAM:
  - `D:\Intern-Dev-V2-\src\scan\gzipSupport.js:434-509`.
  - README V2 `D:\Intern-Dev-V2-\README.md:551-553`.
- V2 dùng NDJSON cho crawl source và filtered records:
  - `D:\Intern-Dev-V2-\src\scan\gzipSupport.js:214-298`.
  - `D:\Intern-Dev-V2-\src\scan\fetchBulkGzip.js:607-628`.
- V2 có incremental skip unchanged:
  - `D:\Intern-Dev-V2-\src\scan\fetchBulkGzip.js:456-500`.
  - `D:\Intern-Dev-V2-\src\scan\fetchBulkGzip.js:671-714`.
- V2 có RabbitMQ worker và prefetch:
  - `D:\Intern-Dev-V2-\src\config\appConfig.js:264-287`.
  - `D:\Intern-Dev-V2-\src\microservices\streamingWorker.js:72-75`.

Bằng chứng báo cáo có sẵn:

- `D:\Intern-Dev-V2-\agents\tasks\019--benchmark-full-fresh-detail-300ms-concurrency-3.md` ghi detail full fresh 20.056 phút, nhanh hơn số cũ 152.924/179.992 phút khoảng 7.62x/8.97x.
- `D:\Intern-Dev-V2-\agents\tasks\147--kiem-tra-docker-hoan-tat-va-danh-gia-thoi-gian-pipeline.md` ghi một lần Docker pipeline khoảng 154.066 phút, với detail 90.922 phút, HSMT 61.625 phút.
- `D:\Intern-Dev-V2-\agents\tasks\151--chay-thu-streaming-batch-100-va-sua-loi-worker.md` ghi tốc độ biến thiên theo network/proxy.

Phản biện:

- File QA nói V2 có thể đạt "hàng ngàn gói/phút" nhưng không đưa benchmark. Mã nguồn cho thấy khả năng scale tốt hơn, không tự chứng minh con số đó.
- README V2 cũng cảnh báo Docker không tự làm request nhanh hơn:
  - `D:\Intern-Dev-V2-\README.md:75`.
- Hiệu năng thật còn phụ thuộc nguồn web, rate limit, proxy/network, SQL Server, disk IO, cấu hình concurrency và tính chất task.

Kết luận: có thể nói V2 có kiến trúc hiệu năng tốt hơn V1, đặc biệt cho scan/incremental/streaming. Không nên dùng các câu tuyệt đối như "ăn đứt hoàn toàn", "rẻ mạt", "hàng ngàn gói/phút" nếu không kèm số đo và cấu hình benchmark.

### 2. V1 phù hợp cá nhân/captcha và V2 phù hợp vận hành lớn

Kết luận: đúng theo hướng tổng quát, nhưng cần nói có điều kiện.

Luận chứng:

- V1 có browser fallback nên phù hợp trường hợp cần mô phỏng phiên người dùng, cookie/header khó lấy bằng HTTP thuần.
- V1 vận hành đơn giản hơn: một app Node, cron và các script.
- V2 cần Redis/RabbitMQ/Docker và nhiều process hơn, phù hợp khi cần tách worker, stream queue, incremental và kiểm soát concurrency.

Phản biện:

- V2 không tự động là "production enterprise" chỉ vì có Docker/RabbitMQ. Cần thêm observability, alerting, retry/dead-letter, backup, migration, resource limit và runbook.
- V1 không phải chỉ dành cho "cá nhân"; nếu workload nhỏ và cần browser session ổn định, V1 vẫn có thể vận hành được.

## Chi tiết kiểm chứng Q2: thêm OCR vào V2

Nhận định trong file QA: nếu V2 cần OCR, nên thêm `ocr-worker-service`, queue riêng `ocr_queue`, task `{ filepath, fileId }`, worker prefetch 1-2, Docker image có Tesseract/Ghostscript/OCRmyPDF/Python.

Kết luận: hướng thiết kế đúng, nhưng hiện là đề xuất, không phải trạng thái hiện có của V2.

Bằng chứng V2 hiện chưa có OCR:

- Không tìm thấy module OCR trong `src`.
- Không có từ khóa `ocrmypdf`, `tesseract`, `ghostscript`, `7z`, `HSMT_YCKT` trong các file cấu hình/chính của V2.

Vì sao đề xuất hợp lý:

- OCR là CPU/IO-bound, khác bản chất với fetch HTTP/network-bound. Tách worker giúp không làm nghẽn worker crawl/detail.
- V2 đã có mô hình queue/prefetch theo worker:
  - `D:\Intern-Dev-V2-\src\config\appConfig.js:264-287` có per-worker prefetch, HSMT mặc định `1`.
  - `D:\Intern-Dev-V2-\src\microservices\streamingWorker.js:72-75` lấy prefetch theo worker.
- V1 đã chứng minh OCR cần queue và concurrency riêng:
  - `D:\Intern-Dev\src\scan\hsmt_yckt_ocr.js:1093-1160`.
  - `D:\Intern-Dev\src\scan\hsmt_yckt_download_ocr.js:249-336`.

Phản biện và bổ sung bắt buộc nếu triển khai:

- Task OCR nên có thêm `sourceHash`, `attempt`, `outputPath`, `sourceType`, `createdAt`, `correlationId`, không chỉ `{ filepath, fileId }`.
- Cần idempotency: nếu file OCR đầu ra đã tồn tại và hash khớp thì skip/reuse.
- Cần retry có giới hạn, dead-letter queue hoặc bảng lỗi riêng.
- Prefetch 1-2 là hợp lý ban đầu, nhưng phải tính thêm `ocrmypdf -j`; nếu mỗi job OCR tự dùng nhiều core thì Rabbit prefetch cao sẽ làm quá tải CPU.
- Cần image Docker riêng cho OCR vì toolchain nặng, không nên nhét vào image worker HTTP nếu không cần.
- Cần schema/logging cho trạng thái OCR, duration, reason skip, error code, page count, output validation.
- Cần giữ ranh giới kiến trúc của repo: worker OCR chỉ tương tác source/file; mapping SQL vẫn nên qua mapper/import layer, không nhúng schema SQL vào scan/OCR module.

Kiến nghị: nếu thêm OCR cho V2, chọn thiết kế "OCR service riêng + RabbitMQ queue riêng + DLQ + hash-based reuse + metadata importer". Không nên đặt OCR trực tiếp vào `streamingWorker` hiện tại.

## Chi tiết kiểm chứng Q3: cron/scheduler V2

Nhận định trong file QA: V2 có scheduler-service, cấu hình env, command Docker, cron tự động kéo token, chạy worker, import DB, cleanup gzip, log DB.

Kết luận: đúng một phần; mô tả cần tách scheduler và command pipeline.

Bằng chứng đúng:

- `D:\Intern-Dev-V2-\docker-compose.yml:34-44` có `scheduler-service`, env `SCHEDULER_ENABLED`, `SCHEDULER_COMMAND`, `SCHEDULED_PIPELINE_STREAMING_COMMAND`, command `scheduler:start`.
- `D:\Intern-Dev-V2-\src\config\appConfig.js:241-257` định nghĩa scheduler config: enabled, cron, timezone, command, runOnStart, pollMs, lockFile, lockStaleMs.
- `D:\Intern-Dev-V2-\src\microservices\cronScheduler.js:17-75` parse cron.
- `D:\Intern-Dev-V2-\src\microservices\cronScheduler.js:77-114` match timezone bằng `Intl.DateTimeFormat`.
- `D:\Intern-Dev-V2-\src\microservices\cronScheduler.js:121-138` spawn command.
- `D:\Intern-Dev-V2-\src\microservices\cronScheduler.js:140-159` dùng file lock và stale theo mtime.
- `D:\Intern-Dev-V2-\src\microservices\runScheduledPipeline.js:3-21` có default steps và command map.
- `D:\Intern-Dev-V2-\src\microservices\runScheduledPipeline.js:50-58` đọc `SCHEDULED_PIPELINE_STEPS`.
- `D:\Intern-Dev-V2-\src\microservices\runStreamingLocalPipeline.js:61-87` streaming local pipeline chạy token, workers, publisher, HSMT post steps.

Điểm cần phản biện:

- Scheduler không tự làm các bước nghiệp vụ. Nó chỉ poll cron, lock rồi spawn `SCHEDULER_COMMAND`.
- Token chỉ được "kéo" nếu command được spawn là pipeline có step streaming/auth:
  - `pipeline:full` gọi `runScheduledPipeline`.
  - Step `streaming` gọi `services:streaming` hoặc command override.
  - `runStreamingLocalPipeline` mới gọi `auth:token:redis`.
- "Import DB" phụ thuộc `SCHEDULED_PIPELINE_STEPS` có `db:setup`, `db:import:full`, `db:verify` hay không.
- "Cleanup gzip" phụ thuộc step `cleanup:gzip`.
- "Log DB" chỉ đúng khi cấu hình logging DB bật; không thể kết luận luôn luôn có DB log chỉ từ scheduler.
- Import V2 không nên được mô tả là idempotent/upsert hoàn toàn. README V2 nêu import vào bảng business cần bảng rỗng để tránh duplicate:
  - `D:\Intern-Dev-V2-\README.md:446`.

Kết luận: câu chính xác hơn là "V2 scheduler chạy command pipeline theo cron; command đó có thể gồm token, streaming worker/publisher, import, verify và cleanup tùy env".

## Chi tiết kiểm chứng Q4: khác biệt cron V1 và cron V2

### V1

Bằng chứng:

- `D:\Intern-Dev\src\jobs\runJob.js:1` dùng `node-cron`.
- `D:\Intern-Dev\src\jobs\runJob.js:87-125` có `isRunning` guard trong process.
- `D:\Intern-Dev\src\jobs\runJob.js:42-77` có file lock chứa PID và kiểm tra process còn sống bằng `process.kill(pid, 0)`.
- `D:\Intern-Dev\src\jobs\runJob.js:129-139` export `runScheduledPipeline` và `startCronJob`.
- `D:\Intern-Dev\test\runJob.test.js:8-68` test skip overlap bằng in-process guard và PID lock.

Kết luận:

- Đúng khi nói V1 dùng `node-cron`.
- Cần bổ sung: V1 không chỉ có PID lock mà còn có in-memory guard.
- V1 chạy function pipeline trong cùng process job, không spawn một command pipeline mới cho mỗi step.

### V2

Bằng chứng:

- `D:\Intern-Dev-V2-\src\microservices\cronScheduler.js:17-75` tự parse cron expression.
- `D:\Intern-Dev-V2-\src\microservices\cronScheduler.js:247-283` dùng `setInterval` poll, mặc định 30 giây.
- `D:\Intern-Dev-V2-\src\microservices\cronScheduler.js:121-138` spawn child process bằng shell command.
- `D:\Intern-Dev-V2-\src\microservices\cronScheduler.js:140-159` lock bằng file và stale theo tuổi file.
- `D:\Intern-Dev-V2-\src\microservices\runScheduledPipeline.js:68-75` chạy các step tuần tự theo env.

Kết luận:

- Đúng khi nói V2 dùng scheduler tự viết thay vì `node-cron`.
- Đúng khi nói V2 linh hoạt hơn nhờ command/steps env.
- Cần phản biện: V2 lock là file lock local/shared volume, không phải distributed lock trên Redis/RabbitMQ. Nếu nhiều host không dùng cùng volume lock, vẫn có nguy cơ overlap.

## Kiến nghị chỉnh sửa nội dung `tong_hop_qa_v1_v2.md`

1. Sửa "V1 lấy token bằng browser" thành "V1 ưu tiên auth cache, probe HTTP, rồi mới fallback Puppeteer khi cache thiếu/hỏng/hết hạn".
2. Sửa "OCR nằm trong script cron chính" thành "OCR/YCKT là job riêng, không thuộc main cron; khi chạy phase all có overlap download và OCR bằng queue nội bộ".
3. Sửa "V2 event-driven microservices" thành "V2 là topology microservice-style bằng Docker/RabbitMQ/Redis cho phần streaming, còn scheduler/import vẫn là command orchestration".
4. Bỏ hoặc gắn điều kiện cho các câu hiệu năng tuyệt đối như "hàng ngàn gói/phút", "rẻ mạt", "ăn đứt". Thay bằng số đo benchmark cụ thể, cấu hình concurrency, network/proxy và thời điểm chạy.
5. Sửa "hai bản thống nhất `Không có dữ liệu`" thành "V2 chuẩn hóa marker `Không có dữ liệu`; V1 xử lý missing theo mapper cũ, thường là `null` hoặc chuỗi theo kiểu cột".
6. Ghi rõ V2 hiện chưa có OCR. Phần OCR là proposal kiến trúc, không phải feature đã có.
7. Ghi rõ scheduler V2 chỉ spawn command. Các hành động token/worker/import/cleanup phụ thuộc command và `SCHEDULED_PIPELINE_STEPS`.
8. Ghi rõ V2 import business table chưa phải upsert/idempotent hoàn toàn; README yêu cầu bảng business rỗng nếu import lại để tránh duplicate.

## Quyết định kiến trúc nếu tiếp tục nâng cấp V2

Lựa chọn đề xuất: giữ V2 theo hướng streaming hiện tại và nếu thêm OCR thì thêm bounded context riêng `ocr-worker-service` với queue riêng.

Lý do:

- OCR dùng CPU, RAM, toolchain hệ thống và thời gian xử lý khác hẳn HTTP fetch.
- Tách queue giúp kiểm soát prefetch/concurrency độc lập.
- Giảm rủi ro một file OCR lỗi làm nghẽn worker detail/HSMT.
- Phù hợp contract hiện có: scan/detail module chỉ tương tác nguồn/file, DB mapping nằm ở mapper/import layer.

Trade-off:

- Tăng số service, image Docker, biến môi trường và runbook.
- Cần thêm retry/dead-letter, artifact retention, observability và cleanup.
- Cần test nhiều hơn cho idempotency, lỗi toolchain và validation output.

Rủi ro còn lại:

- Chưa benchmark lại hai dự án trong cùng môi trường.
- V2 phụ thuộc tốc độ nguồn web, proxy/network và SQL Server; kiến trúc tốt hơn không thay thế số đo thực nghiệm.
- Lock scheduler V2 chưa phải distributed lock đa host.
- DB import V2 còn giới hạn khi import lặp vào bảng business đã có dữ liệu.
- V2 chưa có thiết kế dữ liệu chính thức cho OCR metadata.

## Kiểm chứng đã thực hiện

- Đã đọc file QA trong `D:\Intern-Dev-V2-\tong_hop_qa_v1_v2.md`.
- Đã đọc các file chính của V1:
  - `D:\Intern-Dev\package.json`
  - `D:\Intern-Dev\README.md`
  - `D:\Intern-Dev\src\jobs\runJob.js`
  - `D:\Intern-Dev\src\pipeline\runPipeline.js`
  - `D:\Intern-Dev\src\scan\harvester.js`
  - `D:\Intern-Dev\src\scan\scanner.js`
  - `D:\Intern-Dev\src\scan\searchClient.js`
  - `D:\Intern-Dev\src\jobs\runHsmtYcktJob.js`
  - `D:\Intern-Dev\src\scan\hsmt_yckt_download_ocr.js`
  - `D:\Intern-Dev\src\scan\hsmt_yckt_ocr.js`
  - `D:\Intern-Dev\src\db\cleanImporter.js`
  - `D:\Intern-Dev\src\db\cleanMapper.js`
  - `D:\Intern-Dev\test\runPipeline.test.js`
  - `D:\Intern-Dev\test\runJob.test.js`
- Đã đọc các file chính của V2:
  - `D:\Intern-Dev-V2-\package.json`
  - `D:\Intern-Dev-V2-\README.md`
  - `D:\Intern-Dev-V2-\docker-compose.yml`
  - `D:\Intern-Dev-V2-\src\config\appConfig.js`
  - `D:\Intern-Dev-V2-\src\microservices\cronScheduler.js`
  - `D:\Intern-Dev-V2-\src\microservices\runScheduledPipeline.js`
  - `D:\Intern-Dev-V2-\src\microservices\runStreamingLocalPipeline.js`
  - `D:\Intern-Dev-V2-\src\microservices\runtimeTokenStore.js`
  - `D:\Intern-Dev-V2-\src\microservices\rabbitMqClient.js`
  - `D:\Intern-Dev-V2-\src\microservices\streamingBulkPublisher.js`
  - `D:\Intern-Dev-V2-\src\microservices\streamingWorker.js`
  - `D:\Intern-Dev-V2-\src\scan\gzipSupport.js`
  - `D:\Intern-Dev-V2-\src\scan\fetchBulkGzip.js`
  - `D:\Intern-Dev-V2-\src\db\procurementDbMapper.js`
  - `D:\Intern-Dev-V2-\src\db\importProcurementCrawlGroup.js`
  - `D:\Intern-Dev-V2-\src\db\procurementSchema.js`
- Đã rà từ khóa OCR trong V2 và không thấy implementation hiện có.
- Đã tham chiếu các báo cáo benchmark có sẵn dưới `D:\Intern-Dev-V2-\agents\tasks`.

## Kiểm thử

Không chạy `npm test` vì nhiệm vụ lần này chỉ tạo báo cáo kiểm chứng, không thay đổi hành vi mã nguồn. Kiểm chứng thay thế là static inspection có dẫn file/dòng và đối chiếu test hiện có.

## Kết luận cuối

File `tong_hop_qa_v1_v2.md` có định hướng so sánh đúng ở mức tổng quan: V1 là pipeline tập trung, V2 là pipeline HTTP/gzip/streaming có Redis/RabbitMQ và incremental. Tuy nhiên file cần sửa nhiều câu tuyệt đối hoặc nhầm phạm vi:

- V1 không luôn bắt buộc browser; có cache-first.
- OCR không nằm trong cron chính V1.
- V2 chưa có OCR.
- V2 scheduler chỉ chạy command theo cron, không tự trực tiếp làm toàn bộ nghiệp vụ.
- `Không có dữ liệu` không thống nhất giữa V1 và V2.
- Các tuyên bố hiệu năng cực mạnh cần benchmark kèm cấu hình, không nên chỉ dựa vào kiến trúc.
