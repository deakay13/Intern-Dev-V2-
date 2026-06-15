# Kế hoạch tách Luồng 3 và chạy song song bằng proxy

## Mục tiêu

Hệ thống Docker pipeline đã chạy ổn định: các luồng đã chạy đều `success`, không có failed record. Bước tiếp theo là tách Luồng 3 thành hai service riêng và thử nghiệm mô hình microservices chạy song song để đánh giá tốc độ thực tế:

- Luồng 3.1: tải detail chính.
- Luồng 3.2: tải contractor-result.
- Luồng 4: tải Contract PO.
- Luồng 5: tải HSMT.
- Luồng 2: vừa tải smart-search vừa publish task nếu dùng streaming.

## Kết quả đo độ trễ 10 proxy

Đã đo 2 lần mỗi proxy tới domain nguồn `https://muasamcong.mpi.gov.vn`. Kết quả chỉ ghi `host:port`, không ghi credential.

| Hạng | IP/Port | OK | Avg | Min | Max | Đánh giá |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 0 | IP máy direct | 2/2 | 179 ms | 164 ms | 194 ms | Nhanh nhất, nên dùng cho luồng nhẹ hoặc luồng nhạy |
| 1 | `142.111.67.146:5611` | 2/2 | 1152 ms | 875 ms | 1428 ms | Proxy tốt nhất |
| 2 | `64.137.96.74:6641` | 2/2 | 2193 ms | 1973 ms | 2413 ms | Tốt |
| 3 | `31.58.9.4:6077` | 2/2 | 2459 ms | 2345 ms | 2572 ms | Tốt |
| 4 | `84.247.60.125:6095` | 2/2 | 2497 ms | 2242 ms | 2752 ms | Tốt |
| 5 | `191.96.254.138:6185` | 2/2 | 2576 ms | 2235 ms | 2917 ms | Tốt |
| 6 | `38.154.185.97:6370` | 2/2 | 2852 ms | 2342 ms | 3361 ms | Khá |
| 7 | `104.239.107.47:5699` | 2/2 | 2935 ms | 2617 ms | 3252 ms | Khá |
| 8 | `209.127.138.10:5784` | 2/2 | 3473 ms | 3089 ms | 3857 ms | Dự phòng/chạy tải phụ |
| 9 | `198.105.121.200:6462` | 2/2 | 5755 ms | 4918 ms | 6592 ms | Chậm, chỉ dự phòng |
| 10 | `38.154.203.95:5863` | 2/2 | 6298 ms | 2574 ms | 10022 ms | Dao động mạnh, chỉ dự phòng cuối |

## Đề xuất chia IP/proxy ban đầu

Không nên nhồi cả 10 proxy vào mọi luồng ngay từ đầu, vì proxy chậm có thể kéo giảm tốc độ trung bình và làm retry khó đọc. Nên dùng proxy theo pool riêng từng flow.

| Flow | IP/proxy đề xuất | Lý do |
| --- | --- | --- |
| Luồng 1 Auth | IP máy direct | Luồng nhanh, cần token ổn định. |
| Luồng 2 Smart-search | IP máy direct | Lần trước rất nhanh; nếu full crawl vẫn ít rủi ro hơn HSMT/contractor-result. |
| Luồng 3.1 Detail chính | `142.111.67.146:5611`, `64.137.96.74:6641`, `31.58.9.4:6077` | Detail cần tốc độ nhưng đã có skip/idempotency, dùng 3 proxy tốt nhất để chia tải. |
| Luồng 3.2 Contractor-result | `84.247.60.125:6095`, `191.96.254.138:6185`, `38.154.185.97:6370`, `104.239.107.47:5699` | Đây là bottleneck lớn nhất lần trước, nên cấp nhiều proxy hơn detail. |
| Luồng 4 Contract PO | `209.127.138.10:5784` và có thể thêm `198.105.121.200:6462` nếu cần | Luồng 4 lần trước chạy ổn 22.6 phút, không cần lấy proxy tốt nhất trước. |
| Luồng 5 HSMT | IP máy direct ban đầu | Direct nhanh nhất và lần trước HSMT success. Nếu tiếp tục timeout nhiều, mới test top proxy riêng cho HSMT. |
| Dự phòng | `38.154.203.95:5863` | Độ trễ dao động mạnh, không đưa vào pool chính lúc benchmark đầu tiên. |

## Đánh giá tách Luồng 3 thành 2 service

Tách được và nên tách.

Hiện tại Luồng 3 đang làm hai việc trong cùng một script:

```text
scan:gzip:details
  -> tải detail chính
  -> nếu DETAIL_CONTRACTOR_RESULT_ENABLED=true thì tải contractor-result
```

Lần chạy gần nhất:

- Detail chính của Luồng 3: khoảng 20.6 phút, phần lớn là skipped do dữ liệu đã có.
- Contractor-result: khoảng 70.3 phút.
- Tổng Luồng 3: khoảng 90.9 phút.

Vì contractor-result là phần kéo dài nhất, tách thành service riêng sẽ giúp:

- Chạy detail chính và contractor-result song song.
- Gán proxy/concurrency riêng cho contractor-result.
- Không để contractor-result làm nghẽn Luồng 5 nếu Luồng 5 chỉ cần raw detail chính.
- Dễ benchmark và dễ tắt/bật contractor-result độc lập.

## Phương án triển khai an toàn

### Giai đoạn 1: Tách job-stage nhưng chưa đổi streaming

Mục tiêu là ít rủi ro nhất.

1. Thêm script:

```text
scan:gzip:detail-only
scan:gzip:contractor-result
```

2. `scan:gzip:detail-only` dùng lại `fetchDetailGzip.js` nhưng chạy với:

```text
DETAIL_CONTRACTOR_RESULT_ENABLED=false
```

3. `scan:gzip:contractor-result` dùng module `detailContractorResultFetcher.js` và đọc cùng input từ Luồng 2.

4. Docker Compose thêm:

```text
detail-only-service
contractor-result-service
```

5. Pipeline job-stage mới:

```text
Luồng 1 Auth
  -> Luồng 2 Smart-search
  -> chạy song song:
       Luồng 3.1 Detail-only
       Luồng 3.2 Contractor-result
       Luồng 4 Contract PO
  -> Luồng 5 HSMT sau khi detail-only xong
  -> Luồng 5.1 Extract
  -> Luồng 5.2 Files nếu bật
```

Giai đoạn này chưa cho Luồng 5 chạy trước detail-only để tránh thiếu raw detail khi dựng payload HSMT.

### Giai đoạn 2: Streaming microservices đầy đủ

Khi Giai đoạn 1 ổn, chuyển sang RabbitMQ streaming thật:

```text
Luồng 1 Auth Redis
  -> Redis token

Luồng 2 Streaming Bulk Publisher
  -> tải smart-search page/batch
  -> publish task.detail
  -> publish task.contractor-result
  -> publish task.hoso
  -> publish task.hsmt

Worker Detail
  -> consume detail-tasks
  -> tải detail chính

Worker Contractor-result
  -> consume contractor-result-tasks
  -> tải contractor-result

Worker Ho-so
  -> consume hoso-tasks
  -> tải Contract PO

Worker HSMT
  -> consume hsmt-tasks
  -> nếu thiếu raw detail thì kiểm tra/tải detail cho notifyNo đó
  -> tải 2 endpoint HSMT
```

Lúc này Luồng 2/3.1/3.2/4/5 có thể chạy chồng lên nhau đúng mô hình microservices.

## Cấu hình benchmark đề xuất

### Lần benchmark A: ổn định trước

- Luồng 1: direct.
- Luồng 2: direct.
- Luồng 3.1 detail-only: 3 proxy tốt nhất.
- Luồng 3.2 contractor-result: 4 proxy kế tiếp.
- Luồng 4: 1-2 proxy chậm hơn.
- Luồng 5: direct, concurrency giữ như hiện tại.

Mục tiêu:

- So sánh tổng thời gian với lần chạy cũ `2 giờ 34 phút`.
- Xem contractor-result giảm được bao nhiêu khi không còn chạy sau detail chính.
- Xem HSMT còn timeout/cooldown nhiều không khi chạy gần thời điểm các luồng khác.

### Lần benchmark B: tăng tải có kiểm soát

Chỉ chạy nếu benchmark A không fail:

- Giữ Luồng 5 direct nhưng tăng proxy cho Luồng 4 nếu Luồng 4 còn chậm.
- Thử cho HSMT dùng 1 proxy tốt nhất riêng nếu direct tiếp tục bị timeout nhiều.
- Không dùng hai proxy chậm nhất trong pool chính trừ khi cần dự phòng.

### Lần benchmark C: streaming đầy đủ

Chạy sau khi có `contractor-result-worker`.

Mục tiêu:

- Xác nhận Luồng 2 publish batch 100 record thì Luồng 3.1/3.2/4/5 bắt đầu xử lý ngay.
- Đánh giá queue backlog trong RabbitMQ.
- Đánh giá tổng thời gian khi các luồng chạy overlap thật sự.

## Tiêu chí đạt

- Không có failed record ở Luồng 3.1, 3.2, 4, 5.
- HSMT vẫn fetched đủ `10030/10030`.
- Contractor-result không còn kéo dài tổng Luồng 3 thành hơn 90 phút.
- Tổng thời gian từ Luồng 1 đến Luồng 5.1 giảm rõ so với mốc `2 giờ 34 phút`.
- Log tách riêng theo service để đọc được:
  - detail-only duration
  - contractor-result duration
  - hoso duration
  - hsmt duration
  - retry/cooldown theo từng service

## Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Proxy chậm làm giảm tốc | Không đưa 2 proxy chậm nhất vào pool chính, chỉ dùng dự phòng. |
| HSMT bị timeout khi chạy cùng nhiều luồng | Giữ HSMT direct và concurrency hiện tại ở benchmark A; nếu block tăng thì giảm concurrency/tăng cooldown. |
| Contractor-result ghi raw trùng với Luồng 3 cũ | Khi tách, detail-only phải tắt `DETAIL_CONTRACTOR_RESULT_ENABLED`; contractor-result service ghi vào folder riêng hiện có. |
| Streaming nhiều worker cùng queue không dừng hết | Nếu scale nhiều worker cùng loại, cần gửi đủ `done` message hoặc dùng control queue riêng. |
| Luồng 5 chạy trước detail raw | Trong job-stage, để Luồng 5 chờ detail-only; trong streaming, HSMT worker tự đảm bảo detail cho notifyNo trước khi tải HSMT. |

## Kết luận

Nên tách Luồng 3 thành hai service. Bắt đầu bằng job-stage split trước để ít rủi ro, sau đó mới nâng lên streaming đầy đủ. Với 10 proxy hiện tại, nên dùng 7 proxy tốt nhất cho Luồng 3.1/3.2, 1-2 proxy cho Luồng 4, giữ IP máy cho Luồng 1/2/5 ở benchmark đầu tiên.
