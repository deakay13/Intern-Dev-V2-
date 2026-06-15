# Kiểm tra Docker hoàn tất và đánh giá thời gian pipeline

## Mục tiêu

Kiểm tra lần chạy Docker pipeline gần nhất đã kết thúc chưa và tổng hợp thời gian thực tế của từng luồng.

## Trạng thái Docker

- `docker compose ps -a` chỉ còn:
  - `msc-rabbitmq`: đang chạy, healthy.
  - `msc-redis`: đang chạy, healthy.
- Không còn container crawl/job service như `auth-service`, `bulk-scan-service`, `detail-scan-service`, `hoso-service`, `hsmt-service`, `hsmt-extract-service`.
- Các job container đã tự xóa sau khi hoàn tất vì chạy bằng `docker compose run --rm`.
- Kiểm tra process Node không thấy pipeline Node còn chạy nền.

## Lần chạy được đánh giá

Log chính:

- `src/data/log/docker-services-pipeline-20260611-095840.out.log`
- `src/data/log/docker-services-pipeline-20260611-095840.err.log`

Các log luồng:

- `src/data/log/auth-token-2026-06-11T02-58-42-571Z.log`
- `src/data/log/bulk-gzip-2026-06-11T02-58-45-850Z.log`
- `src/data/log/detail-gzip-2026-06-11T02-58-51-261Z.log`
- `src/data/log/contract-po-gzip-2026-06-11T02-58-51-231Z.log`
- `src/data/log/hsmt-gzip-2026-06-11T04-29-48-373Z.log`
- `src/data/log/hsmt-extract-offline-2026-06-11T05-31-27-519Z.log`

## Bảng thời gian

| Luồng | Script | Bắt đầu UTC | Kết thúc UTC | Thời gian | Trạng thái |
| --- | --- | --- | --- | ---: | --- |
| 1 | `auth:token` | `2026-06-11T02:58:42.571Z` | `2026-06-11T02:58:44.308Z` | 0.029 phút | success |
| 2 | `scan:gzip:bulk` | `2026-06-11T02:58:45.850Z` | `2026-06-11T02:58:49.616Z` | 0.063 phút | success |
| 3 | `scan:gzip:details` | `2026-06-11T02:58:51.261Z` | `2026-06-11T04:29:46.609Z` | 90.922 phút | success |
| 4 | `scan:gzip:hoso` | `2026-06-11T02:58:51.231Z` | `2026-06-11T03:21:29.100Z` | 22.631 phút | success |
| 5 | `scan:gzip:hsmt` | `2026-06-11T04:29:48.373Z` | `2026-06-11T05:31:25.862Z` | 61.625 phút | success |
| 5.1 | `scan:gzip:hsmt:extract` | `2026-06-11T05:31:27.519Z` | `2026-06-11T05:32:46.527Z` | 1.317 phút | success |

Theo giờ Việt Nam, pipeline bắt đầu khoảng `09:58:42` và kết thúc khoảng `12:32:46` ngày `11/06/2026`.

Tổng thời gian thực tế từ Luồng 1 đến Luồng 5.1 là khoảng `154.066 phút`, tức khoảng `2 giờ 34 phút 04 giây`.

## Kết quả dữ liệu chính

- Luồng 2:
  - `recordsWritten`: 10030.
  - `filtered.json`: 10030 record.
  - Lần này bulk gần như dùng dữ liệu có sẵn, chỉ fetch 1 page do `earlyExit.reason = existing-record`.
- Luồng 3:
  - Tổng records đọc: 10030.
  - Detail chính: fetched 364, skipped 9666, failed 0.
  - Contractor-result: fetched 10030, skipped 0, failed 0.
- Luồng 4:
  - Source records: 10030.
  - List fetched 6942, skipped 3088, failures 0.
  - Contracts found/detail records: 3477.
  - Detail fetched 2767, skipped 710, failures 0.
- Luồng 5:
  - Tổng HSMT input: 10030 notifyNo.
  - Fetched 10030, skipped 0, failed 0.
  - `tbmcgtt-hsmt`: 1871 rows.
  - `tbmt-hsmt`: 8159 rows.
- Luồng 5.1:
  - Extracted detail: 1871 rows.
  - Extracted ttc-ldt: 8153 rows.
  - Extracted ttc-vk-adb: 6 rows.
  - Failed files: 0.

## Đánh giá

- Pipeline Docker đã chạy xong phần crawl/extract.
- Luồng lâu nhất là Luồng 3 với 90.922 phút, nguyên nhân chính là phần `contractor-result` chạy 70.281 phút.
- Luồng 5 mất 61.625 phút và có xuất hiện timeout/cooldown trong log, nhưng cuối cùng vẫn success và failed 0.
- Luồng 4 chạy tốt, 22.631 phút, không có list/detail failure.
- Luồng 5.2 tải file HSMT không được tính trong lần này vì pipeline đang chạy theo chế độ skip file download.

## Rủi ro còn lại

- Vì Luồng 2 dùng dữ liệu có sẵn và early exit sau 1 page, thời gian Luồng 2 lần này không phản ánh một lần tải full 200 page từ đầu.
- HSMT đã có dấu hiệu timeout/cooldown; nếu chạy lại full nhiều lần liên tiếp nên giữ delay/cooldown hoặc giảm concurrency để tránh bị block.
- Nếu muốn đánh giá mô hình streaming mới, cần chạy riêng `npm run services:streaming` sau khi không còn job-stage cũ chạy.
