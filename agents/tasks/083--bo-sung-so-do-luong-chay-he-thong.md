# Bổ sung sơ đồ luồng chạy hệ thống

## Mục tiêu

- Bổ sung sơ đồ trực quan vào tài liệu `LUONG_CHAY_HE_THONG.md` để dễ đọc hơn.

## File đã cập nhật

- `LUONG_CHAY_HE_THONG.md`

## Nội dung đã thêm

- Sơ đồ tổng thể toàn hệ thống.
- Sơ đồ folder input/output.
- Sơ đồ 3 nhóm API detail.
- Sơ đồ import database sạch.
- Sơ đồ rule dữ liệu:
  - Missing field -> `"Không có dữ liệu"`.
  - Field tồn tại nhưng `null` -> SQL `NULL`.
  - Field tồn tại nhưng chuỗi rỗng/khoảng trắng -> `""`.
  - Khóa kỹ thuật không dùng marker làm khóa.

## Verification

- Đây là thay đổi tài liệu, không thay đổi logic code.
- Không chạy `npm test`.

## Rủi ro còn lại

- Mermaid cần Markdown viewer có hỗ trợ Mermaid để render thành sơ đồ hình. Nếu viewer không hỗ trợ, người đọc vẫn thấy được source flowchart dạng text.

