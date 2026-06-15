# Báo cáo chạy thử Luồng 5 HSMT gzip

## Mục tiêu

Chạy thử Luồng 5 HSMT gzip sau khi sửa payload lấy theo `notifyNo` từ filtered Luồng 2 và enrich thêm dữ liệu detail Luồng 4.

## Lệnh đã chạy

```powershell
npm run scan:gzip:hsmt
```

## Kết quả quan sát

- Phiên chạy bị dừng do timeout của công cụ sau khoảng 20 phút, không phải do script kết thúc thành công.
- Sau khi timeout, không còn tiến trình `node` đang chạy.
- Chưa sinh `src/data/json/05-hsmt/manifest.json`, nên job chưa hoàn tất toàn bộ.
- Log mới nhất: `src/data/log/hsmt-gzip-2026-06-09T03-30-33-583Z.log`.
- Đã tạo được 3840 file `.gz`.
- Nhóm `detail` đã hoàn tất với 1890 file gzip.
- Nhóm `ttc-ldt` đã chạy tới 1950 file gzip trước khi phiên bị timeout.
- Nhóm `ttc-vk-adb` chưa được chạy tới trong phiên này.

## Lỗi/retry ghi nhận

Log có ghi nhận một retry 500 ở nhóm `ttc-ldt`:

```text
hsmt-ttc-ldt-IB2600216329 failed with status 500
```

Lỗi này được đánh dấu retryable và khác với lỗi cũ của `hsmt-detail-IB2600250315`. Sau sửa payload, probe trước đó với `IB2600250315` đã trả về `200` và `contentEncoding: gzip`, nên lỗi payload thiếu field ở Luồng 5 detail đã được xử lý.

## Nhận định

Luồng 5 đã chạy đúng hướng và đã tải được gzip. Trạng thái hiện tại là chạy chưa xong vì giới hạn timeout của phiên công cụ. Cấu hình `HSMT_FORCE_REFRESH=false` cho phép chạy lại an toàn: các file gzip hợp lệ đã có sẽ được bỏ qua, script tiếp tục xử lý các bản ghi còn thiếu.

## Rủi ro còn lại

- Cần chạy lại với thời gian dài hơn để hoàn tất `ttc-ldt` và `ttc-vk-adb`.
- Nếu endpoint tiếp tục trả 500 lẻ tẻ, cần kiểm tra log theo từng `notifyNo` cụ thể để phân biệt lỗi dữ liệu nguồn, lỗi session/token, hoặc lỗi payload của bản ghi đó.
