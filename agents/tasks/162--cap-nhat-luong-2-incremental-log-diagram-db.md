# Báo cáo task 162 - Cập nhật Luồng 2 incremental, log, README và diagram DB

## Mục tiêu

- Cập nhật Luồng 2 để khi chạy lại không chỉ bỏ record cũ, mà còn phát hiện record cũ đã được cập nhật từ smart-search.
- Đồng bộ tài liệu chính trong `README.md` và `microservices-pipeline-diagram.html`.
- Bổ sung mô tả database gồm diagram quan hệ, bảng, cột và mô tả.
- Kiểm tra logging từng luồng, bổ sung phần còn thiếu.
- Dọn các file Markdown root đã trùng vai trò với README.

## Thay đổi chính

- `src/scan/fetchBulkGzip.js`
  - Bổ sung `sourceUpdatedAt`, `sourceChangeVersion`, `sourceChangeHash` cho record smart-search.
  - Dùng `notifyVersion`, các mốc `publicDateKqlcnt`, `publicDateKqmt`, `decisionDate`, `publicDate`, `originalPublicDate` và hash nội dung để nhận diện record cập nhật.
  - `MERGE_MODE=incremental` giờ phân biệt `newRecords`, `updatedRecords`, `duplicateExistingSkipped`.
  - Early exit chỉ dừng khi gặp record đã tồn tại và không thay đổi.

- `src/microservices/streamingBulkPublisher.js`
  - Luồng 2 streaming dùng cùng logic index/hash với Luồng 2 local.
  - Record cùng key nhưng đã cập nhật vẫn được publish lại sang Luồng 3.1, 3.2 và 4.

- `src/auth/saveRuntimeTokenToRedis.js`
  - Bổ sung job log riêng `auth-token-redis-*.log`.
  - Có `RESULT success/failed` cho bước ghi Redis, ngoài log capture token gốc.

- `README.md`
  - Cập nhật mô tả hệ thống mới nhất.
  - Bổ sung Luồng 2 incremental, record mới/cập nhật, rule chạy lại.
  - Bổ sung log từng luồng.
  - Bổ sung database diagram và bảng/cột/mô tả.

- `microservices-pipeline-diagram.html`
  - Cập nhật sơ đồ Luồng 2: batch 1-100, lọc new/updated rồi publish.
  - Bổ sung bảng logic phát hiện record cập nhật.
  - Bổ sung database diagram, bảng/cột/mô tả.
  - Cập nhật log mẫu và log lỗi.

- `test/mergeIncrementalRecords.test.js`
  - Thêm test record cùng key nhưng cập nhật.
  - Thêm test resolve thời gian nguồn và phát hiện thay đổi bằng version/time/hash.

- `test/streamingBulkPublisher.test.js`
  - Thêm test streaming bulk publish lại record đã cập nhật.

## File đã dọn

Đã xóa các tài liệu root trùng vai trò với README:

- `KE_HOACH_LUONG_HO_SO_CONTRACT_PO.md`
- `KIEM_TRA_FIELD_NULL_KHONG_CO_SMART_SEARCH.md`
- `KIEU_TRUC_MICROSERVICES_PIPELINE.md`
- `LUONG_CHAY_HE_THONG.md`
- `TONG_HOP_HE_THONG_VAN_HANH.md`

Hiện root chỉ còn `AGENTS.md` và `README.md`.

## Quyết định kiến trúc

- Chọn đặt logic phát hiện record cập nhật tại Luồng 2, trong module scan chính, để cả local script và streaming publisher dùng chung một nguồn sự thật.
- Không đưa logic cập nhật vào từng worker 3.1/3.2/4 vì worker chỉ nên nhận task và tải gzip theo task, không quyết định record nào mới/cũ.
- Hash dùng trên whitelist smart-search đã chọn, tránh phụ thuộc vào raw response quá lớn nhưng vẫn đủ phát hiện thay đổi nội dung.
- Rủi ro còn lại: lần chạy đầu sau khi bổ sung thêm field/hash có thể coi một số record cũ là `updatedRecords` vì output cũ chưa có metadata hash. Đây là one-time reprocess chấp nhận được để chuẩn hóa trạng thái.

## Kiểm chứng

- `node --check src\scan\fetchBulkGzip.js`: pass.
- `node --check src\microservices\streamingBulkPublisher.js`: pass.
- `node --check src\auth\saveRuntimeTokenToRedis.js`: pass.
- `npm test`: pass 78/78.
- `npm run microservices:topology`: pass, topology vẫn hiện đầy đủ Luồng 1 đến 8.

## Ghi chú

- Không chạy Docker container crawl thật trong task này.
- Không chạy DB setup/import.
- Không thay đổi cấu hình concurrency/delay hiện có.
