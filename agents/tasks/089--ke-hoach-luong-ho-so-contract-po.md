# Báo cáo tác vụ: Kế hoạch luồng Hồ Sơ Contract PO

## Mục tiêu

Lập kế hoạch thêm một luồng mới để lấy danh sách gói thầu có Hồ Sơ và chi tiết từng Hồ Sơ từ 2 endpoint mới:

- `get-linked-list-contract-po`
- `econsign/contract-info/detail-by-id-for-po`

## Nội dung đã thực hiện

- Tạo tài liệu kế hoạch `KE_HOACH_LUONG_HO_SO_CONTRACT_PO.md`.
- Đề xuất vị trí luồng mới là `Luồng 4: Hồ Sơ Contract PO`, chạy sau detail gzip và trước bước map preview nghiệp vụ.
- Đề xuất folder runtime mới `src/data/json/04-ho-so`.
- Đề xuất script mới `npm run scan:gzip:hoso`.
- Nêu rõ nguyên tắc chỉ lưu gzip thật do server trả về, không tự nén JSON thành `.gz`.
- Tách rõ ranh giới module: scan chỉ tải/giải nén, mapper/import database nằm ở `src/db`.
- Bổ sung kế hoạch test, logging, retry/cooldown, skip file đã có và rủi ro còn lại.

## File thay đổi

- `KE_HOACH_LUONG_HO_SO_CONTRACT_PO.md`
- `agents/tasks/089--ke-hoach-luong-ho-so-contract-po.md`

## Kiểm tra

- Chưa chạy `npm test` vì tác vụ hiện tại chỉ thêm tài liệu kế hoạch, chưa thay đổi code runtime.
- Đã đối chiếu các lệnh và folder hiện có trong `package.json`, `src/config/appConfig.js`, và `LUONG_CHAY_HE_THONG.md` để kế hoạch không lệch với luồng hiện tại.

## Rủi ro còn lại

- Chưa biết payload thật của 2 endpoint mới, cần probe 1-3 record trước khi implement full.
- Chưa có sample response nên chưa thể chốt mapping cuối cùng vào bảng Hồ Sơ/database.
- Endpoint có thể yêu cầu thêm cookie/session ngoài token runtime hiện tại.
