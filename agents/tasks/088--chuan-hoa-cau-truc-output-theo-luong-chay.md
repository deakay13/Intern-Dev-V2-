# Chuẩn hóa cấu trúc output theo luồng chạy
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

Chia lại cấu trúc folder/file runtime để khi chạy từng luồng có thể nhìn folder là biết output thuộc bước nào.

## Cấu trúc mới

```text
src/data/json/
  01-auth/
    runtime-token.json
  02-smart-search/
    gzip/
      page-xxxx.gz
    metadata/
      filtered.json
    detail-input/
      ttc-ldt.json
      ttc-vk-adb.json
      detail.json
  03-detail/
    gzip/
      ttc-ldt/*.gz
      ttc-vk-adb/*.gz
      detail/*.gz
    extracted/
      ttc-ldt.json
      ttc-vk-adb.json
      detail.json
      manifest.json
  05-procurement-mapped/
    ttc-ldt.json
    ttc-vk-adb.json
    detail.json
    manifest.json
```

## Thay đổi đã thực hiện

- Cập nhật `src/config/appConfig.js` để toàn bộ `OUTPUT_PATHS` dùng cấu trúc mới.
- Cập nhật `src/scan/gzipSupport.js` để token cũ vẫn được đọc fallback từ:
  - `src/data/json/auth/runtime-token.json`
  - `src/data/json/runtime-token.json`
- Thêm test `test/runtimeOutputPaths.test.js` để khóa convention folder theo từng luồng.
- Cập nhật tài liệu:
  - `README.md`
  - `LUONG_CHAY_HE_THONG.md`
  - `KIEM_TRA_FIELD_NULL_KHONG_CO_SMART_SEARCH.md`

## Quyết định kiến trúc

- Chỉ đổi path ở `src/config/appConfig.js`, không hard-code path trong từng feature module.
- Giữ tên file group `ttc-ldt.json`, `ttc-vk-adb.json`, `detail.json` vì đây là tên nghiệp vụ/API group người dùng đang dùng.
- Không tự động move/xóa dữ liệu runtime cũ để tránh tác động ngoài ý muốn lên dữ liệu cào hiện có.

## Kiểm chứng

Đã chạy:

```text
node --check src/config/appConfig.js
node --check src/scan/gzipSupport.js
node --check src/scan/fetchBulkGzip.js
node --check src/scan/fetchDetailGzip.js
node --check src/db/exportProcurementMappedPreview.js
node --check src/db/importProcurementPreviewGroup.js
npm test
```

Kết quả:

```text
29/29 tests passed
```

## Rủi ro còn lại

- Dữ liệu runtime cũ vẫn nằm ở folder cũ nếu trước đó đã cào dữ liệu. Chạy lại các luồng sẽ sinh dữ liệu vào folder mới.
- Nếu muốn dùng dữ liệu cũ ngay trong cấu trúc mới mà không crawl lại, cần copy/move thủ công các folder runtime cũ sang tên mới theo mapping ở trên.
