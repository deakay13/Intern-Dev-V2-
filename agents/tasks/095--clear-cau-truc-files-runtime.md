# Báo cáo tác vụ: clear cấu trúc file runtime
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Dọn lại cấu trúc `src/data/json` theo chuẩn luồng mới:
  - `01-auth`
  - `02-smart-search`
  - `03-detail`
  - `04-ho-so`
  - `05-procurement-mapped`
- Không để các folder legacy như `auth`, `gzip`, `by-bidform`, `detail/extracted`, `detail/gzip`, `procurement-mapped`, `metadata` làm nhiễu luồng chạy.

## Thay đổi đã thực hiện

- Migrate runtime data cũ sang cấu trúc mới:
  - `src/data/json/filtered.json` -> `src/data/json/02-smart-search/clean/filtered.json`.
  - `src/data/json/by-bidform/*` -> `src/data/json/02-smart-search/clean/detail-input/*`.
  - `src/data/json/gzip/*` -> `src/data/json/02-smart-search/gzip/*`.
  - `src/data/json/detail/gzip/*` -> `src/data/json/03-detail/gzip/*`.
  - `src/data/json/detail/extracted/{ttc-ldt,ttc-vk-adb,detail,manifest}.json` -> `src/data/json/03-detail/raw/*`.
  - `src/data/json/procurement-mapped/*` -> `src/data/json/05-procurement-mapped/*`.
  - `src/data/json/04-ho-so/smart-search/metadata/contracts.json` -> `src/data/json/04-ho-so/smart-search/clean/contracts.clean.json`.
- Xóa các folder legacy sau khi migrate:
  - `src/data/json/auth`
  - `src/data/json/by-bidform`
  - `src/data/json/gzip`
  - `src/data/json/detail`
  - `src/data/json/procurement-mapped`
  - `src/data/json/04-ho-so/smart-search/metadata`
  - `src/data/json/04-ho-so/list/extracted`
  - `src/data/json/04-ho-so/detail/extracted`
- Xóa 3 file filtered tạm cũ trong detail extracted vì không còn nằm trong luồng chính:
  - `detail-filtered.json`
  - `ttc-ldt-filtered.json`
  - `ttc-vk-adb-filtered.json`

## File code đã cập nhật

- `src/config/appConfig.js`
  - Bỏ các path legacy khỏi `OUTPUT_PATHS`.
  - Giữ một nguồn path chuẩn cho token, smart-search, detail, hồ sơ và mapped clean.
- `src/scan/gzipSupport.js`
  - Bỏ fallback đọc token từ `src/data/json/auth` hoặc `runtime-token.json` cũ.
  - Nếu thiếu token chuẩn, hệ thống tự lấy token mới và ghi vào `01-auth/runtime-token.json`.
- `src/scan/fetchBulkGzip.js`
  - Bỏ fallback đọc `02-smart-search/metadata/filtered.json`.
  - Chỉ đọc/ghi `02-smart-search/clean/filtered.json`.
- `src/scan/fetchHoSoGzip.js`
  - Bỏ fallback đọc `04-ho-so/list/extracted/contract-po-list.json`.
  - Luồng chỉ reuse file clean chuẩn hoặc rebuild từ gzip/network.
- `src/scan/extractHoSoGzip.js`
  - Bỏ fallback đọc `04-ho-so/smart-search/metadata/contracts.json`.
  - Bỏ fallback đọc `04-ho-so/list/extracted/contract-po-list.json`.
  - Nếu không có gzip hoặc raw/clean chuẩn thì báo lỗi rõ ràng.
- `src/db/importContractPoRecords.js`
  - Bỏ fallback import từ `04-ho-so/detail/extracted/contract-po-detail.json`.
  - Import mặc định chỉ đọc `04-ho-so/detail/clean/contract-po-detail.clean.json`.

## Kiểm tra sau khi dọn

- Root `src/data/json` hiện chỉ còn:
  - `01-auth`
  - `02-smart-search`
  - `03-detail`
  - `04-ho-so`
  - `05-procurement-mapped`
- Quét folder legacy không còn kết quả.
- Quét `src`, `README.md`, `package.json` không còn tham chiếu legacy path chính.

## Verification

- Đã chạy:

```powershell
npm test
```

- Kết quả:
  - `39/39` test pass.
  - Không có test fail.

## Quyết định kiến trúc

- Lựa chọn: dùng cấu trúc runtime đánh số và bỏ fallback path cũ.
- Lý do: tránh hai nguồn dữ liệu cùng tồn tại, giảm nhầm lẫn khi chạy lại pipeline, đúng boundary `gzip -> raw -> clean -> import`.
- Trade-off: môi trường nào còn dữ liệu chỉ nằm ở path cũ cần migrate trước hoặc crawl lại từ đầu.
- Rủi ro còn lại: các file runtime trong `src/data/**` là artifact local; nếu xóa sạch thì phải chạy lại đúng thứ tự pipeline để tạo lại.
