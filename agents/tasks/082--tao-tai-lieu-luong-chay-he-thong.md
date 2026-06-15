# Tạo tài liệu luồng chạy hệ thống

## Mục tiêu

- Tạo một file Markdown riêng để mô tả dễ đọc các luồng chạy hệ thống.
- Ghi rõ thứ tự lệnh, folder input/output, rule dữ liệu và quy trình import đủ 3 nhóm vào database.

## File đã tạo

- `LUONG_CHAY_HE_THONG.md`

## Nội dung chính

- Tổng quan hệ thống.
- Rule dữ liệu khi map/import:
  - Missing field -> `"Không có dữ liệu"`.
  - Field tồn tại nhưng `null` -> SQL `NULL`.
  - Field tồn tại nhưng rỗng/khoảng trắng -> `""`.
- Giải thích khóa kỹ thuật không dùng `"Không có dữ liệu"`.
- Luồng lấy token.
- Luồng scan metadata gzip.
- Luồng tải detail gzip.
- Luồng import raw detail.
- Luồng map preview nghiệp vụ.
- Luồng drop DB, setup DB và import đủ 3 nhóm.
- Luồng chạy đầy đủ từ đầu.
- Luồng chỉ import lại từ dữ liệu đã có.
- Luồng hàng ngày.
- Kiểm tra sau import.
- Log runtime.
- Lệnh test.

## Verification

- Đây là thay đổi tài liệu, không thay đổi logic code.
- Không chạy `npm test` vì không có thay đổi behavior.

## Rủi ro còn lại

- Nếu các lệnh hoặc folder runtime thay đổi trong code về sau, cần cập nhật lại file `LUONG_CHAY_HE_THONG.md`.

