# Báo cáo task 171 - Tách đường quan hệ DB diagram trong HTML

## Mục tiêu

- Làm rõ các đường quan hệ trong database diagram của `microservices-pipeline-diagram.html`.
- Tránh các đường FK bị dính chùm, khó phân biệt quan hệ giữa bảng cha và bảng con.

## Thay đổi

- Tách các đường từ `ChuDauTu`, `BenMoiThau`, `NhaThau` vào `ThongTinGoiThau` thành các route riêng.
- Tách các đường từ `ThongTinGoiThau` sang `ThongBaoMoiThau`, `DiaDiem`, `KetQuaChaoGiaTrucTuyen`, `KetQuaLuaChonNhaThau`, `ThongTinChuYeuHopDong` thành nhiều lane x khác nhau.
- Tách các đường từ `ThongTinChung` sang nhóm bảng con thành các lane riêng để không bị chồng lên cùng một trục.
- Điều chỉnh đường từ `LoThau` sang `ThongTinChaoGia` và từ hợp đồng chính sang chi tiết hợp đồng để dễ đọc hơn.

## Kiểm chứng

- Đã đọc lại block SVG quan hệ DB sau khi chỉnh.
- Các path quan hệ đã dùng tọa độ khác nhau thay vì dùng chung một trục dọc.

## Rủi ro còn lại

- Chỉ thay đổi hình vẽ HTML/SVG, không ảnh hưởng code chạy pipeline hoặc database.
