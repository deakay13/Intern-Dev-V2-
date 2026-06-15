# Chạy thử Docker services song song và sửa retry wrapper

## Mục tiêu

Chạy thử nghiệm Docker Compose services để xác nhận các luồng có chạy song song thật không, đồng thời theo dõi log để đánh giá có bị chặn, timeout, status 500 hoặc lỗi proxy hay không.

## Cách chạy

Đã chạy pipeline Docker ở chế độ không tải file HSMT:

```powershell
npm run services:pipeline:skip-files
```

Pipeline dùng Docker Compose one-off service và mount chung `src/data` từ host vào container.

## Kết quả chạy song song

Sau khi Luồng 1 và Luồng 2 chạy xong, Docker chạy đồng thời:

- `detail-scan-service` cho Luồng 3.
- `hoso-service` cho Luồng 4.

Bằng chứng:

- Hai container cùng `Up` trong `docker compose ps -a`.
- Hai log được tạo gần như cùng thời điểm:
  - `detail-gzip-2026-06-11T02-58-51-261Z.log`
  - `contract-po-gzip-2026-06-11T02-58-51-231Z.log`
- Luồng 3 và Luồng 4 cùng tăng tiến độ trong Docker stdout.

## Lỗi phát hiện trong lần chạy đầu

Trong lần test đầu, Luồng 4 có timeout/ECONNRESET retry được, nhưng wrapper lỗi đã làm một số request fail sai với message:

```text
Cannot set property code of which has only a getter
```

Nguyên nhân:

- `src/scan/gzipSupport.js` gán trực tiếp `error.code = "ETIMEDOUT"` vào một số Error của undici/Abort.
- Một số Error có `code` là getter-only nên thao tác gán làm nổ lỗi mới trước khi retry.

## Sửa lỗi

Đã sửa `normalizeRequestError` theo hướng:

- Không mutate `error.code` của Error gốc khi cần đổi mã lỗi timeout.
- Tạo Error mới có `cause` trỏ về Error gốc.
- Gắn `code="ETIMEDOUT"` và `retryable=true` lên Error mới.
- Vẫn mark retryable cho lỗi mạng như `ECONNRESET`, `ETIMEDOUT`, `UND_ERR_SOCKET`.

File thay đổi:

- `src/scan/gzipSupport.js`
- `test/gzipSupport.test.js`

## Kiểm chứng code

Đã chạy:

```powershell
node --test test/gzipSupport.test.js
npm test
npm run services:build
```

Kết quả:

- `test/gzipSupport.test.js`: 4 pass, 0 fail.
- `npm test`: 71 pass, 0 fail.
- Docker image `msc-pipeline-app:local` build lại thành công.

## Kết quả chạy lại sau khi sửa

Luồng 4 đã kết thúc thành công:

- `status=success`
- `notifyNos=10030`
- `listFetched=6942`
- `listSkipped=3088`
- `listFailures=0`
- `contractsFound=3477`
- `detailRecords=3477`
- `detailFetched=2767`
- `detailSkipped=710`
- `detailFailures=0`
- Thời gian: `22.631` phút.

Luồng 3 detail chính đã kết thúc sạch:

- `ttc-ldt`: `rows=8153`, `fetched=364`, `skipped=7789`, `failed=0`.
- `detail`: `rows=1871`, `fetched=0`, `skipped=1871`, `failed=0`.
- `ttc-vk-adb`: `rows=6`, `fetched=0`, `skipped=6`, `failed=0`.

Luồng 3 contractor-result đang tiếp tục chạy:

- Nhóm `detail` đã đạt `1871/1871`.
- Nhóm `ttc-ldt` đang tiếp tục sau mốc `1075/8153`.
- Chưa thấy lỗi `ERROR`, `WARN`, `Retrying`, `status 500`, `ECONN`, `UND_ERR` hoặc lỗi getter-only trong lần chạy sau fix.

## Đánh giá hiện tại

- Docker services chạy song song đúng như mô hình job services.
- Luồng 4 không bị chặn sau khi sửa retry wrapper.
- Luồng 3 detail chính không bị chặn và không có failure.
- Proxy có thể phát sinh timeout/ECONNRESET lẻ tẻ, nhưng đây là lỗi retryable; sau khi sửa wrapper, hệ thống không còn fail sai ở tầng xử lý lỗi.

## Rủi ro còn lại

- Luồng 3 contractor-result chưa hoàn tất tại thời điểm ghi báo cáo; cần tiếp tục theo dõi container `detail-scan-service`.
- Pipeline tổng chưa sang Luồng 5 vì đang đợi Luồng 3 hoàn tất.
- Nếu contractor-result kéo dài hoặc proxy chậm, cần cân nhắc tách contractor-result thành service riêng hoặc bật/tắt độc lập trong test tốc độ.
