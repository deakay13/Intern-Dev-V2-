# Báo cáo tác vụ: lọc 3 file extracted thành filtered

## Mục tiêu

- Từ 3 file trong `src/data/json/detail/extracted/`, tạo thêm 3 file cùng tên có hậu tố `-filtered`.
- Mỗi record chỉ giữ các trường người dùng yêu cầu.

## Thay đổi

- Thêm `src/scan/filterExtractedDetailFields.js`.
- Thêm script `npm run scan:gzip:filter-extracted`.
- Cập nhật `README.md`.

## File đầu ra

- `src/data/json/detail/extracted/ttc-ldt-filtered.json`: `8081` rows.
- `src/data/json/detail/extracted/ttc-vk-adb-filtered.json`: `6` rows.
- `src/data/json/detail/extracted/detail-filtered.json`: `1913` rows.

## Trường được giữ

- `notifyNo`
- `originalPublicDate`
- `planNo`
- `planName`
- `projectName`
- `planType`
- `processApply`
- `bidNo`
- `bidName`
- `capitalDetail`
- `investField`
- `bidForm`
- `contractType`
- `isInternet`
- `bidEstimatePrice`
- `bidEstimatePriceUnit`
- `bidPrice`
- `bidPriceUnit`
- `investTotal`
- `investTotalUnit`
- `isDomestic`
- `bidMode`
- `contractPeriod`
- `contractPeriodUnit`
- `isMultiLot`

## Kiểm chứng

- Đã chạy `node --check src/scan/filterExtractedDetailFields.js`: pass.
- Đã chạy `npm test`: 12 test pass.
- Đã chạy `npm run scan:gzip:filter-extracted`: pass.
- Đã kiểm tra 3 file output:
  - Tổng `10000` rows.
  - Mỗi record có đúng `25` keys.
  - Thứ tự key đúng danh sách yêu cầu.

## Ghi chú

- Với `originalPublicDate`, nếu nguồn không có trường này thì fallback sang `publicDate`.
- Script ưu tiên đọc dữ liệu chính trong `bidoNotifyContractorM`, `bidoNotifyContractorP`, root object và các object detail liên quan.
