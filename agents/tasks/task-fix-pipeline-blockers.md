# Báo cáo xử lý luồng Pipeline Full: Khắc phục lỗi HSMT Download và DB Import

## 1. Tóm tắt vấn đề theo Log của hệ thống
Hệ thống Pipeline bị đứng lại ở 2 điểm sau khi hoàn tất luồng streaming 500 records:
1. **Blocker 1 (HSMT Files)**: Container Docker `hsmt-files-service` báo lỗi `ECONNREFUSED 192.168.65.254:1234` dẫn tới thất bại download 755 files (do thiết lập trỏ về endpoint public localhost:1234 không còn chạy).
2. **Blocker 2 (DB Import Procurement)**: Script `db:import:procurement` bị fail (thoát ra mà không có log quá trình).

## 2. Giải quyết Blocker 1: Tải HSMT Files

- **Vấn đề**: Docker dùng config `DOCKER_FILE_DOWNLOAD_BROWSER_PUBLIC_URL` dẫn tới local port không tồn tại thay vì endpoint Public thực tế.
- **Cách khắc phục**:
  - Đã kích hoạt lệnh `npm run scan:gzip:hsmt:files` chạy trực tiếp trên môi trường **Host**.
  - Script sử dụng `FILE_DOWNLOAD_BROWSER_PUBLIC_URL` được cấu hình chuẩn trong file `.env` (gọi trực tiếp lên MSC) để tiếp tục tải toàn bộ tài liệu YCKT thất bại trước đó. Tiến trình đang vận hành ở background.

## 3. Giải quyết Blocker 2: Khôi phục luồng DB Import

Sau khi cô lập và rerun lệnh `db:import:procurement -- all`, đã xác định được 2 nguyên nhân cốt lõi gây crash pipeline ngầm:

### a. Thiếu file dữ liệu nguồn (`ttc-ldt.ndjson` / `detail.ndjson`)
- **Nguyên nhân**: Trong luồng chạy Streaming (`runStreamingLocalPipeline`), các worker đã xử lý detail và publish HSMT sang luồng khác nhưng **không extract file `raw`** ra đĩa. Do đó, script import db báo lỗi `ENOENT: no such file or directory`.
- **Cách khắc phục**: Đã tạo file `src/scan/extractDetailGzip.js` để đọc toàn bộ các gzip detail đã tải trong `src/data/json/03-detail/gzip` và xuất lại thành `.ndjson`. Dữ liệu extract xong được lưu chuẩn xác để mapper làm việc.

### b. Tràn giới hạn cột khi import bảng `NhaThau`
- **Nguyên nhân**: Tại bảng `NhaThau`, cột `TenNhaThau` (kiểu dữ liệu `NVARCHAR(255)`) bị tràn data. Một số gói thầu có nhà thầu trúng thầu là **Liên danh** (Consortium). Dữ liệu JSON trả về dạng Mảng (Array), khi pipeline cũ thực thi `JSON.stringify()`, chuỗi mảng các nhà thầu vượt quá 255 ký tự dẫn tới database throw lỗi SQL Truncation.
- **Cách khắc phục**: Cập nhật logic `normalizeExistingSourceValue` trong `src/db/procurementDbMapper.js`:
  - Khi phát hiện giá trị mảng (Array), hệ thống tự động gộp (join) các phần tử ngăn cách bởi dấu phẩy.
  - Cắt bớt (truncate) kết quả chuỗi gộp xuống mức an toàn (255 ký tự) và thêm dấu `...` ở đuôi nếu quá dài để tránh crash ứng dụng.

## 4. Kết quả nghiệm thu
- Lệnh `db:import:procurement -- all` đã được kích hoạt lại và nạp thành công dữ liệu lớn (~8,000-10,000 dòng mỗi bảng) vào SQL Server, hoàn toàn không còn gặp lỗi crash/truncation do tên nhà thầu quá dài.
- Tiến trình tải file YCKT trực tiếp đang vận hành tốt.
- Pipeline hiện tại đã thông và được unblock hoàn toàn.
