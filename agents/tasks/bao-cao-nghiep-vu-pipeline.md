# BÁO CÁO NGHIỆP VỤ HỆ THỐNG PIPELINE HSMT YCKT & OCR

Tài liệu này tổng hợp toàn bộ bài toán nghiệp vụ, các thách thức thực tế, phương pháp giải quyết và các giải pháp tối ưu đã được áp dụng trong hệ thống thu thập và xử lý tài liệu Yêu cầu Kỹ thuật (YCKT) từ cổng Mua Sắm Công (MSC).

---

## 1. Bài toán nghiệp vụ tổng quan

Hằng ngày, cổng Mua Sắm Công quốc gia công bố hàng ngàn thông báo mời thầu mới. Mỗi gói thầu đính kèm rất nhiều tài liệu (Bản vẽ, Dự toán, Quyết định phê duyệt, Yêu cầu kỹ thuật...). 

Mục tiêu cốt lõi của hệ thống là **tự động thu thập, chọn lọc, trích xuất và số hóa** duy nhất tài liệu Yêu cầu Kỹ thuật (YCKT) của từng gói thầu để đưa vào cơ sở dữ liệu (Database), phục vụ cho các bài toán phân tích dữ liệu đấu thầu sau này.

```mermaid
graph TD
    A[Cổng Mua Sắm Công] -->|1. Quét thông tin mời thầu| B[Pipeline Thu Thập Dữ Liệu]
    B -->|2. Tải tài liệu đính kèm| C[Quy trình Chọn Lọc YCKT]
    C -->|3. Trích xuất file| D[Hệ thống OCR & Đọc Hiểu]
    D -->|4. Lưu trữ cấu trúc| E[(Database Hệ Thống)]
```

---

## 2. Các vấn đề thực tế và Giải pháp áp dụng

### Vấn đề 1: Thu thập dữ liệu liên tục không cần người vận hành
*   **Thách thức:** Số lượng gói thầu phát sinh mỗi ngày rất lớn. Nếu chạy thủ công bằng tay sẽ dễ bỏ sót, chậm trễ dữ liệu và tốn chi phí nhân sự vận hành.
*   **Giải pháp:** **Lập lịch tự động (CronJob) kết hợp cơ chế Khóa (Lock)**
    *   Hệ thống tự động kích hoạt vào lúc 1 giờ sáng hàng ngày khi lưu lượng truy cập mạng thấp.
    *   Sử dụng cơ chế khóa file (`Lock file`): Khi một tiến trình đang chạy, nó sẽ tạo một khóa. Nếu đến giờ chạy tiếp theo mà tiến trình cũ chưa xong, hệ thống sẽ bỏ qua lượt mới để tránh tranh chấp tài nguyên hoặc ghi đè dữ liệu.
    *   Khóa tự giải phóng sau 24 giờ để phòng ngừa trường hợp hệ thống bị sập đột ngột giữa chừng làm khóa bị kẹt.

### Vấn đề 2: Giám sát hoạt động và chống tràn dung lượng lưu trữ
*   **Thách thức:** Hệ thống hoạt động hoàn toàn tự động nên cần cơ chế cảnh báo khi có lỗi. Đồng thời, các tệp ghi nhật ký (Log) tích lũy qua nhiều tháng sẽ làm đầy bộ nhớ máy chủ.
*   **Giải pháp:** **Nhật ký 3 tầng kết hợp cơ chế dọn dẹp tự động (Retention)**
    *   *Tầng file:* Mỗi phiên chạy tự động tạo một file nhật ký chi tiết ghi nhận số lượng thành công, thất bại và lý do cụ thể.
    *   *Tầng Database:* Lưu trữ tóm tắt trạng thái của các phiên chạy vào Database để dễ dàng truy vấn nhanh qua SQL.
    *   *Cơ chế tự dọn dẹp:* Tự động quét và xóa bỏ toàn bộ file tạm, file log và bản ghi nhật ký cũ hơn 14 ngày. Hỗ trợ chế độ chạy thử (Dry-run) để kiểm tra danh sách file sẽ xóa trước khi thực hiện.

### Vấn đề 3: Lọc đúng tài liệu Yêu cầu Kỹ thuật (YCKT)
*   **Thách thức:** Một gói thầu có thể có hàng chục file đính kèm với tên gọi phức tạp.
    *   *Cách cũ (Legacy - V1):* Tải toàn bộ các file có tên chứa từ khóa "kỹ thuật". Kết quả là tải về rất nhiều file rác như Bản vẽ kỹ thuật, Chỉ dẫn kỹ thuật chung... gây lãng phí dung lượng và làm nhiễu dữ liệu.
*   **Giải pháp:** **Thuật toán chấm điểm và chọn lọc ứng viên (Primary-YCKT - V2)**
    1.  **Thu thập ứng viên:** Quét toàn bộ danh mục tài liệu đính kèm của gói thầu.
    2.  **Chấm điểm tự động:** Mỗi file được chấm điểm dựa trên:
        *   *Vị trí (Role):* Ưu tiên các file nằm trong danh mục kỹ thuật chuyên biệt.
        *   *Từ khóa trong tên:* Điểm cộng cho các từ khóa vàng như `YCKT`, `Yêu cầu kỹ thuật`, `Chương V`... và điểm trừ cực nặng cho các từ rác như `Bản vẽ`, `Quyết định`, `Dự toán`.
        *   *Định dạng:* Ưu tiên định dạng PDF và Word.
    3.  **Chọn 1 đại diện tốt nhất:** Giữ lại duy nhất 1 file có điểm cao nhất để tiến hành tải về.
    4.  **Bóc tách file nén:** Nếu file tốt nhất là file nén (.zip, .rar), hệ thống tự động giải nén và tiếp tục chấm điểm các file bên trong để lấy ra đúng file PDF chứa nội dung YCKT.
    5.  **Cơ chế đối soát (Compare):** Cho phép chạy song song cả 2 cách thu thập cũ và mới để so sánh chéo, đảm bảo thuật toán mới đạt độ phủ tối ưu mà không bỏ sót thông tin quan trọng.

### Vấn đề 4: Số hóa nội dung tài liệu PDF (Đọc hiểu văn bản)
*   **Thách thức:** PDF tải về gồm 2 loại: PDF dạng văn bản gốc (có thể bôi đen copy chữ) và PDF dạng ảnh quét (scan giấy, không thể copy chữ).
*   **Giải pháp:** **OCR Hybrid (2 chiến lược trích xuất)**
    *   *Chiến lược đọc nhanh (Fast Path):* Hệ thống đọc thử 5 trang đầu tiên của file PDF. Nếu trích xuất được hơn 200 ký tự văn bản sạch, hệ thống sẽ sử dụng bộ đọc trực tiếp để lấy toàn bộ nội dung trong chưa đầy 1 giây.
    *   *Chiến lược số hóa ảnh (OCR Fallback):* Đối với các trang PDF dạng ảnh scan, hệ thống tự động chạy công cụ nhận diện ký tự quang học (Tesseract) để dịch ảnh thành chữ.
    *   *Kiến trúc hàng đợi tin nhắn:* Tách rời quá trình Tải file (tốn băng thông mạng) và OCR (tốn CPU xử lý). Hai tiến trình này liên lạc với nhau qua hàng đợi RabbitMQ, cho phép dễ dàng mở rộng quy mô máy chủ OCR độc lập khi lượng file tăng đột biến.

### Vấn đề 5: Phòng tránh bị cổng Mua Sắm Công chặn IP
*   **Thách thức:** Tải tệp tin liên tục với tần suất cao sẽ bị máy chủ MSC nhận diện là tấn công mạng và tiến hành khóa IP.
*   **Giải pháp:** **Cơ chế Điều tốc thích ứng (Adaptive Cooldown)**
    *   Mỗi luồng xử lý (quét danh sách, lấy chi tiết, tải file) đều có cấu hình độ trễ (Delay) và số luồng đồng thời (Concurrency) riêng biệt.
    *   *Cơ chế tự giảm tốc:* Nếu gặp lỗi liên tiếp 3 lần (nghi ngờ bị chặn), hệ thống sẽ tự động dừng 3 phút để giãn cách tần suất truy cập.
    *   *Cơ chế tự tăng tốc:* Khi hệ thống chạy ổn định 25 yêu cầu liên tiếp thành công, nó sẽ tự động thu hẹp thời gian chờ để đẩy nhanh tiến độ thu thập.

### Vấn đề 6: Tối ưu hóa lượng dữ liệu cần xử lý
*   **Thách thức:** Dữ liệu MSC tích lũy qua nhiều năm rất đồ sộ, việc quét lại dữ liệu cũ mỗi ngày là không cần thiết.
*   **Giải pháp:** **Quét gia tăng (Incremental) và sàng lọc trạng thái**
    *   Khi quét danh sách gói thầu hàng ngày, nếu phát hiện gói thầu đã tồn tại trong Database, hệ thống sẽ dừng quét trang tiếp theo ngay lập tức.
    *   Chỉ tập trung xử lý các gói thầu có trạng thái hoàn thành ("Đã trúng thầu") để đảm bảo tính chính xác của thông tin phục vụ phân tích.
    *   Tự động xóa các tệp tin nén tạm thời sau khi đã giải nén thành công để giải phóng không gian ổ cứng.

---

## 3. Bản đồ lưu trữ dữ liệu (Output Directory Layout)

Sau khi được tối ưu hóa, cấu trúc thư mục lưu trữ dữ liệu tải về của hệ thống được tổ chức khoa học theo từng nhóm nguồn dữ liệu và phân tách rõ ràng theo trạng thái xử lý:

| Đường dẫn thư mục | Vai trò nghiệp vụ | Loại dữ liệu lưu trữ |
|:---|:---|:---|
| `files/selection/` | Lưu kết quả chấm điểm và lựa chọn file | Các file báo cáo, so sánh chất lượng chấm điểm của thuật toán. |
| `files/download/detail/` | Lưu trữ file YCKT thuộc nhóm Chi tiết (P1) | File gốc tải về và file PDF được chọn lọc cuối cùng của nhóm P1. |
| `files/download/ttc-ldt/` | Lưu trữ file YCKT thuộc nhóm Thể lệ (P2) | File gốc tải về và file PDF được chọn lọc cuối cùng của nhóm P2. |
| `files/cache/` | Lưu trữ đệm thông tin từ máy chủ | Tối ưu hóa tốc độ tải bằng cách lưu lại metadata của các file đã quét. |
| `ocr/` | Nhật ký và kết quả số hóa văn bản | Thống kê kết quả OCR, danh sách file thành công, thất bại và file bị bỏ qua. |

---

## 4. Quy trình xử lý dữ liệu đầu cuối (End-to-End Flow)

Hệ thống hoạt động tuần tự theo quy trình khép kín sau:

```
[1:00 AM] Kích hoạt CronJob tự động
   │
   ├──► Bước 1: Kiểm tra & tạo file khóa (Lock)
   │
   ├──► Bước 2: Quét danh sách gói thầu mới (Dừng khi gặp gói thầu cũ)
   │
   ├──► Bước 3: Tải thông tin chi tiết từng gói thầu & Lưu trữ dữ liệu thô
   │
   ├──► Bước 4: Chạy thuật toán chấm điểm chọn lọc file YCKT tốt nhất
   │
   ├──► Bước 5: Giải nén tệp zip/rar (nếu có) để tìm file PDF YCKT đích
   │
   ├──► Bước 6: Tải file về thư mục phân loại tương ứng (detail / ttc-ldt)
   │
   ├──► Bước 7: Đưa thông tin file vào hàng đợi và chạy OCR trích xuất chữ
   │
   ├──► Bước 8: Import dữ liệu cấu trúc và nội dung số hóa vào Database
   │
   └──► Bước 9: Giải phóng file tạm, tự động dọn dẹp log/DB cũ hơn 14 ngày
```
