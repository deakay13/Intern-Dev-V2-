# Cập nhật HTML mô tả gzip sang NDJSON

## Yêu cầu

Cập nhật `microservices-pipeline-diagram.html` để phản ánh đúng thay đổi mới: raw `.gz` giữ nguyên, còn output dữ liệu sau giải nén/clean/extracted chuyển sang `.ndjson`.

## Thay đổi đã thực hiện

- Đổi nhãn trong sơ đồ:
  - `detail-input/*.json` thành `detail-input/*.ndjson`.
  - Worker detail/contractor-result/hoso/hsmt hiển thị rõ ghi `.ndjson`.
  - Shared data ghi rõ giữ `.gz` gốc và record `.ndjson`.
- Thêm section `Quy tắc gzip -> NDJSON`.
- Bổ sung bảng quy tắc:
  - Raw response API giữ `.gz`.
  - Smart-search ghi `filtered.ndjson`, `detail-input/*.ndjson`.
  - Detail/contractor-result ghi raw `.ndjson`.
  - Contract PO ghi list/detail `.ndjson`.
  - HSMT ghi raw/clean/extracted `.ndjson`.
  - Manifest/token/summary vẫn giữ `.json`.
- Cập nhật logic thành công để nêu rõ output `.ndjson` của từng luồng.

## File đã thay đổi

- `microservices-pipeline-diagram.html`
- `agents/tasks/160--cap-nhat-html-mo-ta-gzip-sang-ndjson.md`

## Kiểm tra

- Đã rà bằng `rg` các nhãn cũ như `detail-input/*.json`, `filtered.json`, `contract-po-detail.clean.json`.
- HTML hiện có section `Quy tắc gzip -> NDJSON` và các output `.ndjson` chính.

## Rủi ro còn lại

- Không có thay đổi runtime code trong task này.
- Không chạy `npm test` vì chỉ cập nhật HTML tĩnh.
