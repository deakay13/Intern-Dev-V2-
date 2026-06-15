# Sửa lỗi Luồng 5 HSMT status 500 do payload thiếu field

## Vấn đề

Khi chạy Luồng 5, request `hsmt-detail-IB2600250315` retry nhiều lần với lỗi:

```text
failed with status 500
```

## Nguyên nhân

Đã probe live endpoint `lcnt_tbmcgtt_hsmt` và thấy server trả JSON lỗi gzip, trong đó DTO `QueryParamByIdRequest` nhận các field sau là `null`:

- `type`
- `packType`
- `version`
- `viewType`
- `isMultiLot`
- `processApply`

Payload cũ chỉ gửi:

```json
{
  "notifyNo": "IB2600250315"
}
```

Do đó server xử lý lỗi nội bộ và trả `500`.

## Kiểm tra nguồn dữ liệu

Đã đối chiếu `IB2600250315` trong:

- `src/data/json/02-smart-search/clean/filtered.json`
- `src/data/json/02-smart-search/clean/detail-input/detail.json`

Kết quả: cùng `id`, `notifyId`, `notifyNo`, `bidNo`, `bidForm`, `isMultiLot`. `detail-input` đúng là được sinh từ `filtered.json`, nên lỗi không phải do sai `notifyNo`.

Để bám đúng yêu cầu, Luồng 5 đã được chỉnh lại đọc trực tiếp `filtered.json`, sau đó tự chia nhóm theo `bidForm`.

## Thay đổi

- `src/scan/fetchHsmtGzip.js`
  - Đọc `OUTPUT_PATHS.filteredOutputFile` trực tiếp.
  - Chia nhóm bằng `getDetailApiGroupKey`/`getDetailApiGroup`.
  - Merge thêm raw detail `src/data/json/03-detail/raw/<group>.json` theo `notifyNo` để lấy field DTO còn thiếu.
- `src/scan/hsmtPayloadBuilder.js`
  - Payload HSMT hiện gồm `id`, `notifyId`, `notifyNo`, `type`, `packType`, `version`, `viewType`, `isMultiLot`, `bidNo`, `processApply`.
  - `version` ưu tiên `version`, `notifyVersion`, `getVersionDTOS[0].version`, `versionDTOS[0].version`.
- `test/hsmtPayloadBuilder.test.js`
  - Cập nhật test payload theo DTO mới.
- `README.md`, `LUONG_CHAY_HE_THONG.md`, `agents/tasks/119--ke-hoach-hsmt-endpoints-luong-5.md`, `agents/tasks/120--trien-khai-luong-5-hsmt-gzip-theo-notifyno.md`
  - Cập nhật mô tả nguồn `filtered.json` và payload thực tế.

## Xác minh

- Probe live 1 request `IB2600250315` sau khi sửa payload:
  - `statusCode`: `200`
  - `contentEncoding`: `gzip`
  - `rawBytes`: `4277`
- `npm test -- test/hsmtPayloadBuilder.test.js`: pass 5/5.
- `npm test`: pass 55/55.
- `node --check src/scan/fetchHsmtGzip.js`: pass.
- `node --check src/scan/hsmtPayloadBuilder.js`: pass.

## Rủi ro còn lại

- Chưa chạy full `npm run scan:gzip:hsmt` sau bản sửa.
- Cần theo dõi manifest để phát hiện record nào thiếu raw detail hoặc vẫn thiếu field DTO.
