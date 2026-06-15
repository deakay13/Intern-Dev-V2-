# Báo cáo dồn slot request cho detail và contractor-result

## Mục tiêu

- Luồng 3 khởi đầu vẫn chạy 3 nhóm, mỗi nhóm 3 request.
- Khi nhóm nhỏ hoàn tất, slot request rảnh được dồn cho nhóm còn nhiều dữ liệu.
- Detail chính dồn slot sang `ttc-ldt`.
- Contractor-result dồn slot sang `detail`.
- Tổng request toàn pha vẫn không vượt quá `DETAIL_GROUP_PARALLELISM * DETAIL_CONCURRENCY_PER_GROUP`.

## Thay đổi đã thực hiện

- Thêm `src/scan/groupConcurrencyPlanner.js` để tính giới hạn concurrency theo nhóm.
- Cập nhật `src/scan/fetchDetailGzip.js`:
  - Khi `DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY=true`, detail chính dùng shared pool.
  - `ttc-ldt` có thể tăng từ `3 -> 6 -> 9` khi các nhóm khác xong.
  - Nếu tắt cấu hình này, hệ thống quay lại cách chạy cũ theo từng nhóm độc lập.
- Cập nhật `src/scan/detailContractorResultFetcher.js`:
  - Contractor-result dùng shared pool tương tự.
  - Target dồn slot là nhóm `detail`.
  - Ví dụ: `ttc-ldt=3`, `ttc-vk-adb=3`, `detail=3`; khi hai nhóm đầu xong, `detail` có thể lên `9`.
- Thêm cấu hình:
  - `.env`
  - `.env.example`
  - `DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY=true`
- Cập nhật `README.md` để mô tả hành vi mới.

## File đã thay đổi

- `src/config/appConfig.js`
- `src/scan/groupConcurrencyPlanner.js`
- `src/scan/fetchDetailGzip.js`
- `src/scan/detailContractorResultFetcher.js`
- `test/mergeIncrementalRecords.test.js`
- `.env`
- `.env.example`
- `README.md`

## Kiểm tra đã chạy

- `node --check src/scan/fetchDetailGzip.js`: pass.
- `node --check src/scan/detailContractorResultFetcher.js`: pass.
- `node --check src/scan/groupConcurrencyPlanner.js`: pass.
- `npm test`: pass 63/63 test.

## Lưu ý vận hành

- Process `scan:gzip:details` đang chạy trước khi sửa code sẽ không tự dùng logic mới vì Node đã load code cũ lúc process start.
- Logic mới chỉ có hiệu lực từ lần chạy `npm run scan:gzip:details` tiếp theo.
- Nếu web phản ứng xấu với việc dồn slot, có thể tắt bằng:

```env
DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY=false
```
