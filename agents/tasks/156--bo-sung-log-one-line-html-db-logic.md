# Báo cáo bổ sung log one-line, database và logic vận hành vào HTML

## Mục tiêu

- Bổ sung mẫu log cho từng luồng.
- Đổi terminal progress của đường streaming chính sang một dòng cập nhật tại chỗ.
- Bổ sung cấu trúc database vào `microservices-pipeline-diagram.html`.
- Bổ sung logic thành công, lỗi, retry, cooldown, done/drain vào HTML.

## Thay đổi code

- Thêm `src/logging/terminalProgress.js`
  - Cung cấp helper cập nhật terminal bằng `\r`.
  - Khi tiến độ thay đổi, dòng cũ được ghi đè thay vì in dòng mới.
  - Khi xong/lỗi thì xuống dòng một lần để terminal sạch.

- Cập nhật `src/auth/saveRuntimeTokenToRedis.js`
  - Luồng 1 hiển thị một dòng:
    - đang lấy token;
    - đang ghi Redis;
    - xong hoặc lỗi.

- Cập nhật `src/microservices/streamingBulkPublisher.js`
  - Luồng 2 hiển thị một dòng:
    - batch hiện tại;
    - tổng page đã publish;
    - tổng record đã publish;
    - page range gần nhất.

- Cập nhật `src/microservices/streamingWorker.js`
  - Worker Luồng 3.1, 3.2, 4, 5 hiển thị một dòng:
    - `processed=current/expected`;
    - `success`;
    - `skipped`;
    - `failed`;
    - riêng detail có thêm `hsmtBatches`.

- Cập nhật `src/scan/fetchHsmtGzip.js`
  - Tắt log adaptive multiline trong helper HSMT batch để không phá dòng progress của Luồng 5 streaming.

## Thay đổi HTML

- Cập nhật `microservices-pipeline-diagram.html`
  - Thêm bảng log mẫu từng luồng.
  - Thêm mẫu dòng terminal khi đang chạy.
  - Thêm mẫu dòng `RESULT job result` khi chạy xong.
  - Thêm bảng logic khi thành công.
  - Thêm bảng logic khi lỗi/retry/cooldown/fail.
  - Thêm bảng cấu trúc database đích:
    - dimension: `ChuDauTu`, `BenMoiThau`, `NhaThau`;
    - core: `ThongTinGoiThau`, `ThongBaoMoiThau`, `ThongTinChung`;
    - detail: `ThongTinCoBan`, `ThongTinDuThau`, `ThongTinHangHoa`, `ThongTinChaoGia`;
    - result: `KetQuaChaoGiaTrucTuyen`, `KetQuaLuaChonNhaThau`;
    - HSMT: `HoSoMoiThau`;
    - contract: `ThongTinChuYeuHopDong`, `ThongTinChiTietHopDong`;
    - location: `DiaDiem`.
  - Thêm mục mô tả file HTML này có những phần nào.

## Mẫu terminal one-line

```text
[Luồng 2 bulk] batch=40 pages=80 records=4000 last=78-79
[detail worker] running processed=1000/9998 success=1000 skipped=0 failed=0 hsmtBatches=10
[contractorResult worker] running processed=1000/9998 success=1000 skipped=0 failed=0
[hoso worker] running processed=1000/9998 success=1000 skipped=0 failed=0
[hsmt worker] running processed=1000/9998 success=998 skipped=2 failed=0
```

Các dòng này cập nhật tại chỗ trong terminal, không in thêm dòng tiến độ mới.

## Kiểm chứng

Đã chạy:

```powershell
node --check src/logging/terminalProgress.js
node --check src/microservices/streamingBulkPublisher.js
node --check src/microservices/streamingWorker.js
node --check src/auth/saveRuntimeTokenToRedis.js
npm test
docker compose config --quiet
npm run microservices:topology
npm run services:build
docker compose ps -a
```

Kết quả:

- Full test: pass `71/71`.
- Docker compose config: pass.
- Docker image build thành công:
  - `msc-pipeline-app:local`
  - Image ID: `0a8e407f5dfa`
  - Created: `2026-06-12 21:03:55 +0700`
  - Size: `471MB`
- Không có job container đang chạy; chỉ còn Redis/RabbitMQ cũ ở trạng thái exited.

## Ghi chú

- Terminal one-line được áp dụng cho đường streaming chính.
- Các script local/offline như extract hoặc DB vẫn ưu tiên ghi JSON summary/log file vì thường chạy độc lập sau crawl.
