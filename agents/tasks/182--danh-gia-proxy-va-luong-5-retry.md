# Đánh giá proxy và khả năng Luồng 5 gây retry

## Bối cảnh

Người dùng yêu cầu kiểm tra lại toàn bộ IP proxy xem đã ưu tiên proxy có độ trễ thấp nhất chưa, đồng thời đánh giá liệu retry có thể do Luồng 5 nhiều task quá hay không.

## Việc đã kiểm tra

- Đọc cấu hình proxy và concurrency hiện tại trong `.env`.
- Đọc `src/microservices/localProxyRouter.js`.
- Đọc log streaming cũ của lần chạy `2026-06-15T12-03-42Z`.
- Đo 10 proxy trong `PROXY_POOL_DETAIL` tới `https://muasamcong.mpi.gov.vn`, mỗi proxy 2 mẫu.

## Kết quả proxy

Router hiện tại không tự xếp hạng proxy theo latency. Nó dùng round-robin theo đúng thứ tự khai báo trong `.env`.

Kết quả đo proxy tới portal:

| Thứ hạng đo | Proxy | Trung bình |
| --- | --- | ---: |
| 1 | `142.111.67.146:5611` | 2531ms |
| 2 | `191.96.254.138:6185` | 3305ms |
| 3 | `104.239.107.47:5699` | 3480ms |
| 4 | `64.137.96.74:6641` | 3507ms |
| 5 | `84.247.60.125:6095` | 3540ms |
| 6 | `198.105.121.200:6462` | 3667ms |
| 7 | `38.154.185.97:6370` | 3910ms |
| 8 | `209.127.138.10:5784` | 4024ms |
| 9 | `38.154.203.95:5863` | 4075ms |
| 10 | `31.58.9.4:6077` | lỗi `UND_ERR_ABORTED` cả 2 mẫu |

## Kết quả Luồng 5

- `PROXY_DIRECT_FLOW_KEYS=auth,smart-search,hsmt,file-download`, nên Luồng 5 HSMT và Luồng 5.2 file download đang đi direct bằng IP máy, không đi proxy.
- Log HSMT worker chỉ có dòng start, không có `WARN`, `ERROR`, `retry`, `ETIMEDOUT`.
- Retry trong log cũ nằm ở:
  - Luồng 3 detail.
  - Luồng 3.2 contractor-result.
  - Luồng 4 Contract PO.
- Luồng 5.1 và 5.2 là bước sau streaming, chỉ chạy sau khi streaming worker hoàn tất. Lần chạy bị dừng trước khi tới các bước này, nên 5.1/5.2 không thể là nguyên nhân retry trong log đó.

## Nhận định

- Chưa ưu tiên proxy nhanh nhất trong cấu hình hiện tại.
- Nguyên nhân retry không phải Luồng 5 nhiều task. Retry xuất hiện trước khi các bước offline 5.1/5.2 chạy và tập trung ở các luồng dùng proxy.
- Proxy `31.58.9.4:6077` nên đưa ra khỏi active pool hoặc cho vào cuối danh sách cooldown.

## Đề xuất tiếp theo

- Sắp xếp lại `PROXY_POOL_DETAIL`, `PROXY_POOL_CONTRACTOR_RESULT`, `PROXY_POOL_CONTRACT_PO` theo thứ tự latency đo được.
- Tạm loại proxy lỗi khỏi pool active.
- Nếu muốn chắc hơn, thêm proxy health/cooldown trong `localProxyRouter` để proxy timeout bị loại tạm thời thay vì tiếp tục round-robin.
