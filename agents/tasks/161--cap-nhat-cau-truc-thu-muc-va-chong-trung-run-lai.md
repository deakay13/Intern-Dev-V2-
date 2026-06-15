# Cập nhật cấu trúc thư mục và chống trùng khi chạy lại
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Yêu cầu

Kiểm tra và cập nhật cấu trúc thư mục/tài liệu để đúng boundary, design pattern và SOLID. Đồng thời làm rõ hệ thống chạy lần đầu hay chạy lại, nếu chạy lần 2/lần 3 gặp dữ liệu trùng thì xử lý thế nào.

## Thay đổi đã thực hiện

- Cập nhật `README.md` theo cấu trúc NDJSON mới:
  - `filtered.ndjson`
  - `detail-input/*.ndjson`
  - `03-detail/raw/*.ndjson`
  - `03-detail/contractor-result/raw/*.ndjson`
  - `contract-po-list.*.ndjson`
  - `contract-po-detail.*.ndjson`
  - `05-hsmt/raw/*.ndjson`
  - `05-hsmt/clean/*.ndjson`
  - `05-hsmt/extracted/*.ndjson`
- Bổ sung quy ước boundary thư mục:
  - `src/config`
  - `src/auth`
  - `src/scan`
  - `src/microservices`
  - `src/db`
  - `src/logging`
  - `src/data`
- Bổ sung phần `Chạy Lần Đầu Và Chạy Lại`.
- Cập nhật `stream:bulk` để khi `MERGE_MODE=incremental`:
  - đọc `filtered.ndjson` hiện có;
  - không publish lại task cho record đã tồn tại;
  - vẫn merge record mới vào `filtered.ndjson`;
  - ghi summary có `existingRecords`, `mergeMode`, `merge`.
- Thêm test cho hành vi streaming bulk chạy lại không publish task trùng.

## File đã thay đổi

- `README.md`
- `src/microservices/streamingBulkPublisher.js`
- `test/streamingBulkPublisher.test.js`
- `agents/tasks/161--cap-nhat-cau-truc-thu-muc-va-chong-trung-run-lai.md`

## Kết luận về trạng thái lần đầu

Workspace hiện tại không còn là trạng thái trắng/lần đầu vì `src/data/json` đang có runtime artifact:

- Khoảng `43,334` file `.gz`.
- Khoảng `205` file `.json` cũ.

Code mới vẫn đọc fallback `.json` cũ trong giai đoạn chuyển đổi, nhưng run mới sẽ ghi output record dạng `.ndjson`.

## Xử lý trùng khi chạy lần 2/lần 3

- Luồng 2 local `scan:gzip:bulk`: `MERGE_MODE=incremental` bỏ record trùng theo `id/notifyId`, thêm record mới lên đầu, có thể early exit khi gặp record cũ.
- Luồng 2 streaming `stream:bulk`: đã cập nhật để bỏ publish task trùng nếu record đã có trong `filtered.ndjson`.
- Luồng 3/4/5: với `*_FORCE_REFRESH=false`, dùng lại gzip hợp lệ và chỉ tải phần thiếu/hỏng.
- Luồng 5.2: với `HSMT_FILE_DOWNLOAD_FORCE_REFRESH=false`, bỏ qua file binary đã tồn tại.
- `db:import:procurement-preview`: yêu cầu bảng nghiệp vụ rỗng để tránh insert trùng.
- `db:import:contract-po`: có kiểm tra entity/gói thầu/hợp đồng đã tồn tại và bỏ qua hợp đồng trùng theo `goi_thau_id + SoHieuHopDong`.

## Kiểm tra

- `node --check src/microservices/streamingBulkPublisher.js`: pass.
- Test mục tiêu `node --test test/streamingBulkPublisher.test.js test/ndjsonSupport.test.js test/runtimeOutputPaths.test.js`: pass `6/6`.
- `npm test`: pass `75/75`.
- `npm run microservices:topology`: pass.
- Rà `README.md`, `microservices-pipeline-diagram.html`, `src`, `test` không còn output path JSON cũ như `filtered.json`, `contract-po-detail.clean.json`.

## Rủi ro còn lại

- Runtime artifact cũ vẫn còn trên disk. Không xóa tự động để tránh mất dữ liệu người dùng.
- Nếu muốn chạy lại từ đầu hoàn toàn, cần xóa runtime data/volume và dùng database rỗng hoặc database mới.
