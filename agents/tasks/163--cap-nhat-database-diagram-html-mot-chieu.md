# Báo cáo task 163 - Cập nhật database diagram HTML một chiều

## Mục tiêu

- Chỉnh `microservices-pipeline-diagram.html` để diagram database không còn dạng markdown/ASCII.
- Biểu diễn quan hệ ràng buộc đúng tính chất bảng cha -> bảng con theo khóa ngoại.
- Tránh thể hiện quan hệ hai chiều gây nhầm lẫn ownership dữ liệu.

## Thay đổi

- Tách CSS cho SVG pipeline chính và SVG database để không ảnh hưởng kích thước lẫn nhau.
- Thay diagram ASCII bằng SVG database diagram trực quan:
  - Dimension -> `ThongTinGoiThau`.
  - `ThongTinGoiThau` -> `ThongBaoMoiThau`, `DiaDiem`, `KetQua*`, `ThongTinChuYeuHopDong`.
  - `ThongBaoMoiThau` -> `ThongTinChung`, `HoSoMoiThau`.
  - `ThongTinChung` -> các bảng con nghiệp vụ.
  - `LoThau` -> `ThongTinChaoGia`.
  - `ThongTinChuYeuHopDong` -> `ThongTinChiTietHopDong`.
- Bổ sung chú thích trong diagram: mũi tên đi từ bảng được tham chiếu sang bảng giữ khóa ngoại.
- Rà lại SVG và khóa rõ `marker-start: none`, chỉ dùng `marker-end`.
- Chỉnh lại connector từ đường cong/cắt ngang sang đường gấp khúc một chiều trái sang phải.
- Đặt `LoThau` gần `ThongTinChaoGia` để quan hệ `LoThau -> ThongTinChaoGia` không còn nhìn như đường vòng hai chiều.

## Kiểm chứng

- Đã kiểm tra nhanh trong file HTML có class `db-svg`, heading `Diagram quan hệ chính`, và không còn khối diagram ASCII/markdown.
- Đã rà danh sách connector trong SVG: mọi path quan hệ DB đều đi từ parent/source sang child/FK target và chỉ có mũi tên ở cuối.
- Không thay đổi logic runtime hoặc script Node.

## Rủi ro còn lại

- Chưa mở trình duyệt để chụp ảnh xác nhận hiển thị pixel do task chỉ yêu cầu cập nhật file HTML.
