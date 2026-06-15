# Triển khai Luồng 5 HSMT gzip theo NotifyNo
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

Triển khai Luồng 5 để tải gzip HSMT từ 2 endpoint mới dựa trên `notifyNo` của `filtered.json` Luồng 2, dùng chung token runtime của các luồng trước, có cấu trúc vận hành tương tự Luồng 3 và Luồng 4: tải gzip thật, giải nén, ghi raw/clean, manifest, log, skip/resume và retry/cooldown an toàn.

Endpoint:

- `detail` -> `lcnt_tbmcgtt_hsmt`
- `ttc-ldt`, `ttc-vk-adb` -> `lcnt_tbmt_hsmt?token=`

## Quyết định kiến trúc

Chọn thêm runner scan riêng `src/scan/fetchHsmtGzip.js` và payload builder riêng `src/scan/hsmtPayloadBuilder.js`.

Lý do:

- HSMT là tương tác source-system nên nằm ở tầng `src/scan`, không đặt HTTP call trong mapper/database.
- Payload hiện tại dùng khóa chính `notifyNo` đúng yêu cầu và bổ sung các field DTO từ raw detail khi có: `type`, `version`, `isMultiLot`, `bidNo`, `processApply`.
- Luồng dùng chung `readOrCreateRuntimeToken`, `buildEndpointWithRuntimeToken`, `requestGzipToFile`, `runWithAdaptiveConcurrency`, `createGzipChunkLogger`.
- `requestGzipToFile` chỉ ghi `.gz` khi server trả gzip thật, tránh tự nén JSON thành gzip giả.

Đánh đổi:

- Chưa map HSMT vào database; Luồng 5 hiện tạo raw/clean để các luồng sau sử dụng.
- Endpoint `lcnt_tbmcgtt_hsmt` mặc định không có query `?token=` theo URL được cung cấp; luồng vẫn dùng headers/cookie runtime. Nếu probe thật yêu cầu token query, có thể đổi `HSMT_URL_TBMCGTT` trong `.env` sang URL có `?token=`.

Rủi ro còn lại:

- Probe live sau đó xác nhận payload chỉ `{ "notifyNo": "..." }` làm endpoint trả 500 vì DTO thiếu `type/version/processApply/isMultiLot`; đã cập nhật payload builder.
- Shape response thật đã được kiểm tra tối thiểu với `IB2600250315`; cần tiếp tục quan sát manifest khi chạy full.
- Output mapper hiện vẫn ở `05-procurement-mapped`; tài liệu đã ghi Luồng 6 nhưng chưa đổi path runtime mapper để tránh gây xáo trộn ngoài phạm vi Luồng 5.

## File đã thay đổi

- `.env.example`: thêm cấu hình HSMT an toàn.
- `package.json`: thêm script `scan:gzip:hsmt`.
- `src/config/appConfig.js`: thêm `HSMT_ENDPOINT_URLS`, `SCAN_CONFIG.hsmt*`, `OUTPUT_PATHS.hsmt*`.
- `src/scan/hsmtPayloadBuilder.js`: thêm registry nhóm endpoint, payload `{ notifyNo }`, dedupe/normalize theo `notifyNo`.
- `src/scan/fetchHsmtGzip.js`: thêm runner tải gzip, giải nén, ghi raw/clean/manifest/log.
- `test/hsmtPayloadBuilder.test.js`: thêm test payload/group/dedupe.
- `README.md`: cập nhật Luồng 5, lệnh chạy, output/log.
- `LUONG_CHAY_HE_THONG.md`: cập nhật sơ đồ từ Luồng 1 đến Luồng 8 và mô tả Luồng 5.
- `agents/tasks/119--ke-hoach-hsmt-endpoints-luong-5.md`: kế hoạch đã được cập nhật trước khi triển khai.
- `agents/tasks/120--trien-khai-luong-5-hsmt-gzip-theo-notifyno.md`: report task này.

## Cấu trúc output Luồng 5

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

## Cấu hình an toàn mặc định

```env
HSMT_ENABLED_GROUPS=detail,ttc-ldt,ttc-vk-adb
HSMT_FORCE_REFRESH=false
HSMT_GROUP_PARALLELISM=1
HSMT_CONCURRENCY_PER_GROUP=2
HSMT_REQUEST_DELAY_MS=300
HSMT_MAX_ATTEMPTS=12
HSMT_COOLDOWN_MS=180000
HSMT_COOLDOWN_EVERY_FAILURES=3
```

## Đã xác minh

- `npm test -- test/hsmtPayloadBuilder.test.js`: pass 5/5.
- `npm test`: pass 55/55.
- `node --check src/scan/fetchHsmtGzip.js`: pass.
- `node --check src/scan/hsmtPayloadBuilder.js`: pass.

## Chưa làm

- Chưa chạy full `npm run scan:gzip:hsmt`; mới probe live 1 request `IB2600250315` sau khi sửa payload và endpoint trả `200`, gzip.
- Chưa mở rộng mapper Luồng 6 để tiêu thụ dữ liệu HSMT.
