# Cập nhật sơ đồ luồng chính theo yêu cầu
> **Lưu ý hiện tại sau Task 167:** Đây là báo cáo lịch sử. Luồng preview/mapped JSON đã bị xoá khỏi hệ thống; các lệnh `db:preview:*`, `db:import:procurement-preview` và output `05/06-procurement-mapped` không còn thuộc luồng hiện hành. Luồng hiện tại dùng `db:import:procurement` đọc trực tiếp NDJSON crawl/raw; xem `README.md` và `agents/tasks/167--xoa-preview-json-va-import-truc-tiep-ndjson-crawl.md`.

## Mục tiêu

- Điều chỉnh tài liệu `LUONG_CHAY_HE_THONG.md` theo đúng luồng chính người dùng muốn:
  - Lấy token.
  - Tải gzip từ smart-search.
  - Chia 3 nhóm input.
  - Tải detail gzip 3 nhóm.
  - Giải nén thành 3 nhóm JSON.
  - Map nghiệp vụ ra 3 file JSON sạch.
  - Setup database/schema nếu chưa có.
  - Import 3 file mapped vào database.
  - Kiểm tra sau import và hoàn tất.

## File đã cập nhật

- `LUONG_CHAY_HE_THONG.md`

## Nội dung đã chỉnh

- Đổi sơ đồ tổng thể thành `Sơ Đồ Luồng Chính Mong Muốn`.
- Bỏ `db:drop` khỏi luồng chính.
- Đổi sơ đồ import DB thành:
  - `db:preview:procurement -- all`
  - `db:setup`
  - `db:import:procurement-preview -- all`
- Chuyển `db:drop` thành luồng tùy chọn khi muốn xóa sạch DB trước khi import lại.
- Cập nhật lại các mục:
  - Luồng setup/import đủ 3 nhóm.
  - Luồng chạy đầy đủ từ đầu.
  - Luồng chỉ import lại từ dữ liệu đã có.
  - Luồng hàng ngày.

## Lưu ý vận hành

- `db:setup` chỉ tạo database/schema/table nếu chưa có, không xóa dữ liệu cũ.
- `db:import:procurement-preview -- all` hiện yêu cầu bảng nghiệp vụ đang rỗng để tránh insert trùng dữ liệu.
- Nếu DB đã có dữ liệu cũ và muốn import lại từ đầu, cần chạy luồng tùy chọn `db:drop` trước `db:setup`.

## Verification

- Đây là thay đổi tài liệu, không thay đổi logic code.
- Không chạy `npm test`.

## Rủi ro còn lại

- Nếu sau này muốn import thêm dữ liệu vào DB đã có dữ liệu mà không drop, cần bổ sung cơ chế merge/upsert cho bảng nghiệp vụ.

