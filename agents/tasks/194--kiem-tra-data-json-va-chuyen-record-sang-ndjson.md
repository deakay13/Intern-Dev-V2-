# Kiểm tra data JSON và chuyển record sang NDJSON

## Mục tiêu

Rà lại toàn bộ `src/data/json` để xác định file nào còn là JSON, chuyển các output dữ liệu record/chunk có thể lớn sang NDJSON nhằm giảm số lượng file và giảm tải khi đọc/ghi runtime.

## Kết quả kiểm tra runtime data

Sau khi rà `src/data/json/**/*.json`, hiện chỉ còn 3 file JSON:

- `src/data/json/01-auth/runtime-token.json`
- `src/data/json/05-hsmt/extract-manifest.json`
- `src/data/json/05-hsmt/files/technical-requirement-files-manifest.json`

Các file này được giữ JSON vì là token/manifest metadata dạng object, không phải dữ liệu record sau giải nén. Dữ liệu crawl/raw/clean/extracted/chunk chính đã là NDJSON.

## Thay đổi chính

- Cập nhật `src/scan/contractPoSource.js`:
  - `contract-source.json` -> `contract-source.ndjson`.
  - `contract-list-source.json` -> `contract-list-source.ndjson`.
  - Ghi source Contract PO theo nhiều dòng NDJSON:
    - 1 dòng `metadata`.
    - nhiều dòng `record`.
    - nhiều dòng `listRow`.
  - Reader vẫn dựng lại payload object cũ để không đổi hành vi Luồng 4.
  - Vẫn fallback đọc JSON legacy nếu còn file cũ trong runtime.
- Cập nhật manifest HSMT file-download hiện tại:
  - Trường `chunkFile` và toàn bộ `chunks[*].chunkFile` trỏ về `technical-requirement-file-chunks.ndjson`.
  - Không còn tham chiếu `chunk-xxxx.json` trong runtime data.
- Cập nhật `README.md` để đường dẫn Contract PO source dùng `.ndjson`.
- Bổ sung test cho writer Contract PO source NDJSON.

## File đã thay đổi

- `README.md`
- `src/scan/contractPoSource.js`
- `test/contractPoPayload.test.js`
- `src/data/json/05-hsmt/files/technical-requirement-files-manifest.json`

## Đã kiểm tra

- `npm test`: pass 109/109.
- Rà runtime JSON:
  - Chỉ còn `runtime-token.json` và manifest JSON.
- Rà legacy path:
  - Không còn tham chiếu runtime/code/tài liệu tới `contract-source.json` hoặc `contract-list-source.json`.
  - Không còn tham chiếu runtime/code/tài liệu tới `chunk-0001.json` ngoài test migration legacy.

## Rủi ro còn lại

- Manifest vẫn là JSON theo thiết kế vì đây là metadata job, không phải dữ liệu record. Nếu đổi manifest sang NDJSON một dòng thì không giảm đáng kể dung lượng nhưng sẽ làm tăng thay đổi ở các reader/logger.
- `runtime-token.json` phải giữ JSON để auth/token fallback đọc được ổn định.
