# Báo cáo lọc bidoInvBiddingDTO nhóm detail HSMT

## Mục tiêu

Lọc toàn bộ dữ liệu nhóm `detail` trong HSMT, lấy các trường sau trong `bidoInvBiddingDTO`:

- `id`
- `notifyNo`
- `chapterCode`
- `formCode`
- `formValue`

## Nguồn dữ liệu

- `src/data/json/05-hsmt/extracted/detail.json`

## Output

- `src/data/json/05-hsmt/extracted/detail-bidoInvBiddingDTO-fields.json`

## Kết quả

- Số dòng nguồn HSMT detail: 1890.
- Tổng item `bidoInvBiddingDTO`: 2123.
- Số dòng output: 2123.
- Không có dòng thiếu `bidoInvBiddingDTO`.
- Không có giá trị null ở 5 trường đã lọc.
- Output chỉ chứa đúng 5 trường yêu cầu, không có field thừa.

## Kiểm chứng

Đã đọc lại file output và kiểm tra:

- Tổng dòng: 2123.
- `id`: 0 null.
- `notifyNo`: 0 null.
- `chapterCode`: 0 null.
- `formCode`: 0 null.
- `formValue`: 0 null.
- Extra keys: không có.

## Rủi ro còn lại

- `formValue` vẫn giữ nguyên dạng chuỗi JSON gốc từ hệ thống nguồn, chưa parse sâu thành object/table.
