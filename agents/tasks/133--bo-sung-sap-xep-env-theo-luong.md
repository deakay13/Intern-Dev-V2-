# Báo cáo bổ sung sắp xếp `.env` theo luồng

## Mục tiêu

- Bổ sung cấu trúc comment và nhóm cấu hình trực tiếp trong `.env`, không chỉ trong `.env.example`.
- Giữ nguyên giá trị runtime hiện có, đặc biệt là thông tin SQL Server, token, cookie và các endpoint đang dùng.
- Đảm bảo cấu hình mới vẫn được `src/config/appConfig.js` đọc bình thường.

## Thay đổi đã thực hiện

- Sắp xếp `.env` theo các nhóm vận hành:
  - Luồng 1: auth/capture portal.
  - Luồng 2: smart-search gzip.
  - Luồng 3: detail gzip và contractor-result.
  - Luồng 4: Contract PO.
  - Luồng 5: HSMT gzip.
  - Luồng 5.2: tải file yêu cầu kỹ thuật.
  - Luồng 7-8: SQL Server.
- Bổ sung các khóa HSMT và tải file HSMT còn thiếu trong `.env`.
- Giữ các giá trị nhạy cảm hiện có bằng cách đọc lại `.env` cũ và ghi lại theo cấu trúc mới, không in secret ra log.
- Kiểm tra các biến đã loại khỏi `.env.example` không còn được dùng:
  - `CONTRACT_PO_PAGE_START`
  - `CONTRACT_PO_PAGE_END`
  - `CONTRACT_PO_PAGE_SIZE`
  - `DETAIL_EXTRACT_CHUNK_SIZE`

## File liên quan

- `.env`
- `.env.example`
- `src/config/appConfig.js`
- `test/runtimeOutputPaths.test.js`
- `agents/tasks/132--cleanup-cau-hinh-va-kiem-tra-code-khong-doi-chuc-nang.md`

## Kiểm tra đã chạy

- Parse cấu hình qua `src/config/appConfig.js`:
  - `DETAIL_CONTRACTOR_RESULT_ENABLED=true`
  - `HSMT_FILE_DOWNLOAD_CHUNK_SIZE=100`
  - database đang được đọc là `WareHouseV2`
  - password SQL Server có tồn tại nhưng không được in giá trị.
- Tìm biến cấu hình đã bỏ trong `.env`, `.env.example`, `src`, `README.md`, `TONG_HOP_HE_THONG_VAN_HANH.md`: không còn match.
- Chạy `npm test`: pass 59/59 test.

## Rủi ro còn lại

- `.env` là runtime artifact và có secret nên không nên commit. Cấu trúc đã được đồng bộ với `.env.example`, nhưng giá trị thực tế vẫn phụ thuộc môi trường máy đang chạy.
- Không chạy lại live crawl vì yêu cầu hiện tại chỉ là bổ sung cấu trúc `.env` và xác minh cấu hình không lệch.
