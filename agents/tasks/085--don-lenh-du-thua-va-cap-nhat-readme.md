# Dọn lệnh dư thừa và cập nhật luồng chính
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

Dọn các script và module không còn nằm trong luồng vận hành hiện tại, giữ nguyên chức năng của luồng đang dùng:

```text
auth:token
-> scan:gzip:bulk
-> scan:gzip:details
-> db:preview:procurement -- all
-> db:setup
-> db:import:procurement-preview -- all
```

## Thay đổi đã thực hiện

- Bỏ khỏi `package.json` các script ngoài luồng:
  - `scan:gzip:extract`
  - `db:drop`
  - `db:reset:procurement-schema`
  - `db:import:details`
- Xóa các module không còn được gọi bởi luồng chính:
  - `src/scan/extractDetailGzip.js`
  - `src/db/dropDatabase.js`
  - `src/db/resetProcurementSchema.js`
  - `src/db/importDetailRecords.js`
  - `src/db/detailRowMapper.js`
  - `src/db/detailSchema.js`
- Xóa test tương ứng với module đã bỏ:
  - `test/dropDatabase.test.js`
  - `test/detailRowMapper.test.js`
- Chỉnh `src/db/setupDatabase.js` để tự sở hữu phần tạo database/schema tối thiểu, sau đó tạo các bảng nghiệp vụ qua `src/db/procurementSchema.js`.
- Chỉnh `src/db/procurementSchema.js` để chỉ còn trách nhiệm tạo schema bảng nghiệp vụ hiện tại, không giữ logic drop/reset/legacy table.
- Bỏ config mồ côi `DETAIL_EXTRACT_CHUNK_SIZE` khỏi `src/config/appConfig.js` và `.env.example`.
- Cập nhật `.env.example` để dùng `DB_DATABASE=WareHouseV2`.
- Viết lại `README.md` theo luồng hiện tại và các lệnh còn dùng.
- Viết lại `LUONG_CHAY_HE_THONG.md` với sơ đồ luồng chính, folder, rule mapping và import.
- Bổ sung `test/setupDatabase.test.js` để kiểm tra SQL tạo database/schema.

## File đã thay đổi

- `.env.example`
- `README.md`
- `LUONG_CHAY_HE_THONG.md`
- `package.json`
- `src/config/appConfig.js`
- `src/db/setupDatabase.js`
- `src/db/procurementSchema.js`
- `test/procurementSchema.test.js`
- `test/setupDatabase.test.js`

## File đã xóa

- `src/scan/extractDetailGzip.js`
- `src/db/dropDatabase.js`
- `src/db/resetProcurementSchema.js`
- `src/db/importDetailRecords.js`
- `src/db/detailRowMapper.js`
- `src/db/detailSchema.js`
- `test/dropDatabase.test.js`
- `test/detailRowMapper.test.js`

## Kiểm chứng

Đã chạy kiểm tra cú pháp:

- `node --check src/auth/getRuntimeToken.js`
- `node --check src/scan/fetchBulkGzip.js`
- `node --check src/scan/fetchDetailGzip.js`
- `node --check src/db/exportProcurementMappedPreview.js`
- `node --check src/db/setupDatabase.js`
- `node --check src/db/importProcurementPreviewGroup.js`
- `node --check src/config/appConfig.js`

Đã chạy test:

```text
npm test
24/24 tests passed
```

Đã rà lại bằng `rg`, không còn tham chiếu tới các script/module/biến đã bỏ trong:

- `package.json`
- `README.md`
- `LUONG_CHAY_HE_THONG.md`
- `.env.example`
- `src/auth`
- `src/config`
- `src/db`
- `src/scan`
- `test`

## Quyết định kiến trúc

- Chọn giữ `db:setup` là lệnh an toàn, chỉ tạo database/schema/bảng nếu thiếu.
- Không giữ lệnh drop/reset trong luồng chính vì người dùng hiện muốn import từ JSON nghiệp vụ đã map, không xóa DB bằng script trong pipeline.
- Không giữ raw detail import vì luồng hiện tại import từ `procurement-mapped/*.json` vào bảng nghiệp vụ.
- `procurementSchema.js` chỉ khai báo schema hiện tại; thao tác phá hủy schema sẽ là một tính năng riêng nếu cần sau này.

## Rủi ro còn lại

- `db:import:procurement-preview -- all` hiện vẫn yêu cầu bảng nghiệp vụ rỗng để tránh trùng dữ liệu. Nếu cần import lặp vào database đã có dữ liệu, cần bổ sung merge/upsert riêng.
- `.env` thật của máy vẫn có thể còn biến cũ; code không còn đọc `DETAIL_EXTRACT_CHUNK_SIZE`, nên biến đó nếu còn trong `.env` sẽ không ảnh hưởng.
