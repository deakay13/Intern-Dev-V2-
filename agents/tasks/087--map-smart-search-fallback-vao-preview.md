# Map smart-search fallback vào preview nghiệp vụ
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

Cho phép mapper nghiệp vụ dùng các field có trong smart-search để bù khi detail response của 3 nhóm bị thiếu, `null` hoặc rỗng.

## Thay đổi đã thực hiện

- Cập nhật `src/scan/fetchBulkGzip.js`:
  - Giữ nguyên 6 field lõi để gọi detail: `id`, `notifyId`, `notifyNo`, `bidForm`, `status`, `statusForNotify`.
  - Thêm whitelist field smart-search fallback như `bidCloseDate`, `bidOpenDate`, `investorCode`, `investorName`, `locations`, `contractorName`, `bidPrice`, `decisionDate`, `planNo`, `planType`, `originalPublicDate`, `processApply`, `bidName`, `investField`, `isDomestic`, `bidMode`.
  - Không tự tạo field fallback bằng `null` nếu smart-search không có field đó.
- Cập nhật `src/db/procurementPreviewMapper.js`:
  - Đổi thứ tự lấy source: detail response là nguồn ưu tiên.
  - Metadata smart-search chỉ dùng làm fallback khi detail không có value.
  - Cho `NhaThau`, `DiaDiem` và placeholder `KetQuaChaoGiaTrucTuyen` dùng được fallback metadata khi detail không tạo được row đủ dữ liệu.
- Cập nhật test:
  - `test/mergeIncrementalRecords.test.js`: kiểm tra whitelist field smart-search được giữ và field vắng mặt không bị tạo null.
  - `test/procurementPreviewMapper.test.js`: kiểm tra metadata fallback có tác dụng và detail vẫn thắng metadata khi detail có value.
- Cập nhật tài liệu:
  - `README.md`
  - `LUONG_CHAY_HE_THONG.md`
  - `KIEM_TRA_FIELD_NULL_KHONG_CO_SMART_SEARCH.md`

## Kiểm chứng

Đã chạy:

```text
node --check src/scan/fetchBulkGzip.js
node --check src/db/procurementPreviewMapper.js
npm test
```

Kết quả:

```text
28/28 tests passed
```

## Cách áp dụng cho dữ liệu

Để các file JSON hiện có nhận field fallback mới, cần chạy lại từ luồng 2:

```powershell
npm run scan:gzip:bulk
npm run scan:gzip:details
npm run db:preview:procurement -- all
```

Nếu cần enrich toàn bộ record cũ, nên rebuild `filtered.json`/`by-bidform` thay vì chỉ chạy incremental giữ dữ liệu cũ.

## Rủi ro còn lại

- Nếu `MERGE_MODE=incremental` giữ lại record cũ chưa có field fallback, các record đó vẫn chưa được bù dữ liệu từ smart-search.
- Một số field smart-search là mảng, ví dụ `contractorName`, `bidName`, `bidPrice`; mapper giữ nguyên giá trị nguồn ở preview, còn bước insert SQL sẽ normalize theo kiểu cột.
