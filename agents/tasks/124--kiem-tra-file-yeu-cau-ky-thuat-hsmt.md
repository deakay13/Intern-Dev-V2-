# Báo cáo kiểm tra file Yêu cầu kỹ thuật trong HSMT

## Mục tiêu

Kiểm tra trong JSON HSMT đã giải nén xem các file có tên `Yêu cầu kỹ thuật` hoặc biến thể/tên viết tắt tương tự có định dạng file khác nhau như thế nào.

## Phạm vi dữ liệu

- `src/data/json/05-hsmt/extracted/detail.json`: 1890 dòng.
- `src/data/json/05-hsmt/extracted/ttc-ldt.json`: 1950 dòng.
- `ttc-vk-adb` chưa có gzip nên chưa có dữ liệu để kiểm tra.

## Cách kiểm tra

- Chỉ xét các trường attachment/file trong `bidInvContractorOfflineDTO`, gồm:
  - `fileName`
  - `decisionFileName`
  - `briefFileName`
  - `otherFileName`
  - `listOtherFile`
- Tìm các tên chứa biến thể:
  - `Yêu cầu kỹ thuật`
  - `Yêu cầu về kỹ thuật`
  - Không dấu: `Yeu cau ky thuat`
  - Viết tắt gần nghĩa: `TS kỹ thuật`
  - Từ khóa chung: `kỹ thuật`

## Kết quả

- Tìm được 14 attachment file liên quan kỹ thuật.
- Tất cả 14 file đều nằm ở nhóm `ttc-ldt`.
- Tất cả 14 file đều nằm trong field `briefFileName`.
- Tất cả 14 file đều có định dạng `.pdf`.
- Không tìm thấy file attachment dạng `YCKT` trong dữ liệu hiện tại.

## Thống kê biến thể

- `Yêu cầu kỹ thuật` / `Yeu cau ky thuat`: 9 file `.pdf`.
- `Yêu cầu về kỹ thuật` hoặc tên chỉ chứa `kỹ thuật`: 4 file `.pdf`.
- `TS kỹ thuật`: 1 file `.pdf`.

## Thống kê toàn bộ attachment HSMT hiện có

- Tổng attachment file name: 2186.
- `.pdf`: 2184.
- `.xlsx`: 1.
- `.docx`: 1.
- Hai file không phải PDF không thuộc nhóm tên `Yêu cầu kỹ thuật`:
  - `PL02_Du toan Quan doc du an G26A_CBIT.xlsx`
  - `PL01_TOR Quan doc du an G26A_CBIT.docx`

## Rủi ro còn lại

- `detail` không có attachment file name trong `bidInvContractorOfflineDTO` ở dữ liệu đã giải nén.
- `ttc-vk-adb` chưa có gzip nên chưa thể kết luận cho nhóm này.
- Nếu tên file được nhúng trong nội dung form/table thay vì field attachment, kiểm tra này không xem đó là file thật.
