# Báo cáo tổng hợp hệ thống vận hành và xử lý lỗi

## Mục tiêu

Tổng hợp toàn bộ hệ thống hiện tại thành tài liệu vận hành chi tiết, bao gồm:

- Thứ tự các luồng.
- Cấu trúc input/output.
- Quy tắc gzip/raw/clean/extracted/files.
- Cách lọc và tải file HSMT `Yêu cầu kỹ thuật`.
- Các lỗi thường gặp theo từng luồng.
- Hướng xử lý và nguyên tắc resume.

## Thay đổi đã thực hiện

- Thêm tài liệu:
  - `TONG_HOP_HE_THONG_VAN_HANH.md`

## Nội dung chính

Tài liệu mới mô tả:

- Luồng 1: lấy token.
- Luồng 2: smart-search gzip.
- Luồng 3: detail gzip và contractor-result.
- Luồng 4: Contract PO.
- Luồng 5: HSMT gzip.
- Luồng 5.1: HSMT extract offline.
- Luồng 5.2: lọc và tải file `Yêu cầu kỹ thuật` bằng `fileId`.
- Luồng 6-8: map preview, setup DB, import DB.
- Bảng lỗi và cách xử lý cho từng luồng.
- Checklist vận hành trước/trong/sau khi chạy.

## Kiểm chứng

- Đã đối chiếu với `README.md`, `LUONG_CHAY_HE_THONG.md`, `package.json`.
- Không thay đổi code thực thi trong task này.
- Không chạy `npm test` vì đây là thay đổi tài liệu thuần.

## Rủi ro còn lại

- Tài liệu phản ánh trạng thái hiện tại của repo và dữ liệu runtime hiện có.
- Nếu sau này đổi endpoint, schema DB, hoặc thêm nhóm `ttc-vk-adb` HSMT file download, cần cập nhật lại tài liệu.
