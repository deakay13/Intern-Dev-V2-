# Căn chỉnh thư mục output Primary-YCKT theo cấu trúc Legacy

## Thay đổi gì

Cấu hình lại đường dẫn lưu file của mode `primary-yckt` để giống với cấu trúc
thư mục của mode `legacy`, cụ thể:

- **Trước:** File gốc lưu vào `files/selected-source/{packageKey}__...`, PDF
  bóc tách lưu vào `files/selected-pdf/{packageKey}__...` (2 thư mục phẳng riêng biệt).
- **Sau:** Cả file gốc và PDF đều lưu vào `files/download/{sourceGroup}/{notifyNo}__...`
  (phân nhóm theo `detail`/`ttc-ldt` giống legacy).

## File thay đổi

- `src/scan/hsmtYcktDownloader.js`
  - `selectedSourcePathFor()`: Dùng `downloadDir/{group}/` thay vì `selectedSourceDir/`
  - `selectedPdfPathFor()`: Dùng `downloadDir/{group}/` thay vì `selectedPdfDir/`
  - Bỏ tạo thư mục `selectedSourceDir` và `selectedPdfDir` trong `downloadSelectedYcktFiles()`
  - Summary output dùng `downloadDir` thay vì 2 trường `selectedSourceDir`/`selectedPdfDir`

## Giữ nguyên

- Toàn bộ logic chấm điểm, chọn lọc YCKT (scoring, ranking, selection)
- Logic bóc tách file nén (archive extraction)
- Logic retry download và cooldown
- Luồng OCR (publisher + worker) — vẫn đọc `selectedPdfPath` từ manifest
- Tất cả 3 mode (`legacy`, `primary-yckt`, `compare`) vẫn hoạt động

## Xác minh

- `npm test`: 141/141 test pass
- Không có test nào bị skip hay fail
