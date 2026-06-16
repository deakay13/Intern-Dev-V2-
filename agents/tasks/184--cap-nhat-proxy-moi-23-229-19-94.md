# Cập nhật proxy mới 23.229.19.94

## Bối cảnh

Người dùng cung cấp danh sách proxy mới, thay proxy lỗi trước đó bằng `23.229.19.94:8689`.

## Việc đã làm

- Probe proxy mới `23.229.19.94:8689` tới `https://muasamcong.mpi.gov.vn`.
- Kết quả probe:
  - Lần 1: `200`, khoảng `3339ms`.
  - Lần 2: `200`, khoảng `3130ms`.
- Cập nhật `.env` cho các pool:
  - `PROXY_POOL`
  - `PROXY_POOL_DETAIL`
  - `PROXY_POOL_CONTRACTOR_RESULT`
  - `PROXY_POOL_CONTRACT_PO`
- Đưa proxy mới vào vị trí thứ 2 sau `142.111.67.146:5611`.
- Giữ `PROXY_POOL_HSMT` và `PROXY_POOL_FILE_DOWNLOAD` trống vì HSMT/file-download đang đi direct theo `PROXY_DIRECT_FLOW_KEYS`.

## Thứ tự active mới

1. `142.111.67.146:5611`
2. `23.229.19.94:8689`
3. `191.96.254.138:6185`
4. `104.239.107.47:5699`
5. `64.137.96.74:6641`
6. `84.247.60.125:6095`
7. `198.105.121.200:6462`
8. `38.154.185.97:6370`
9. `209.127.138.10:5784`
10. `38.154.203.95:5863`

## Xác minh

- App config đọc được 10 proxy cho detail, contractor-result và contract-po.
- Proxy đầu tiên là `142.111.67.146:5611`.
- Proxy thứ hai là `23.229.19.94:8689`.
- `docker compose ps` không có container nào đang chạy.

## Ghi chú

- Không cần build lại Docker vì chỉ thay `.env`; container sẽ đọc cấu hình mới khi chạy lần tiếp theo.
