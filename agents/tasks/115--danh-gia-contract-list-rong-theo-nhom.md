# Báo cáo task 115 - Đánh giá Contract PO list rỗng theo nhóm

## Mục tiêu

- Kiểm tra các response `list-contract-for-po` rỗng đang rơi vào nhóm nào trong 3 nhóm đầu vào:
  - `ttc-ldt`
  - `ttc-vk-adb`
  - `detail`
- Nguồn đối chiếu:
  - `src/data/json/02-smart-search/clean/detail-input/ttc-ldt.json`
  - `src/data/json/02-smart-search/clean/detail-input/ttc-vk-adb.json`
  - `src/data/json/02-smart-search/clean/detail-input/detail.json`
  - `src/data/json/02-smart-search/contract-list/clean/contract-list-source.json`

## Cách tính

- Mỗi `notifyNo` trong 3 file input được xem là một list cần gọi `list-contract-for-po`.
- `contract-list-source.json` chỉ chứa các `notifyNo` có contract.
- Vì vậy:
  - Có trong input nhưng không có contract trong `contract-list-source.json` = list rỗng.
  - Có contract trong `contract-list-source.json` = list không rỗng.

## Tổng quan

- Tổng `notifyNo` đã gọi list: `10000`.
- List rỗng: `7755`.
- List có contract: `2245`.
- Contract tìm được: `3280`.
- List failures: `0`.

## Theo nhóm

- `ttc-ldt`
  - Tổng `notifyNo`: `8104`.
  - List rỗng: `6463`.
  - List có contract: `1641`.
  - Contract tìm được: `1948`.
  - Tỷ lệ rỗng: `79.75%`.
  - Chiếm `83.34%` tổng số list rỗng toàn hệ thống.
- `detail`
  - Tổng `notifyNo`: `1890`.
  - List rỗng: `1286`.
  - List có contract: `604`.
  - Contract tìm được: `1332`.
  - Tỷ lệ rỗng: `68.04%`.
  - Chiếm `16.58%` tổng số list rỗng toàn hệ thống.
- `ttc-vk-adb`
  - Tổng `notifyNo`: `6`.
  - List rỗng: `6`.
  - List có contract: `0`.
  - Contract tìm được: `0`.
  - Tỷ lệ rỗng: `100.00%`.
  - Chiếm `0.08%` tổng số list rỗng toàn hệ thống.

## Theo bidForm

- Trong `ttc-ldt`
  - `DTRR`: `4294/5487` rỗng, tỷ lệ `78.26%`.
  - `CHCT`: `2159/2598` rỗng, tỷ lệ `83.10%`.
  - `DTHC`: `5/12` rỗng, tỷ lệ `41.67%`.
  - `TVCN`: `3/5` rỗng, tỷ lệ `60.00%`.
  - `CGTT`: `2/2` rỗng, tỷ lệ `100.00%`.
- Trong `detail`
  - `CGTTRG`: `1286/1890` rỗng, tỷ lệ `68.04%`.
- Trong `ttc-vk-adb`
  - `KHAC`: `6/6` rỗng, tỷ lệ `100.00%`.

## Đánh giá

- Nhóm rỗng nhiều nhất theo số lượng tuyệt đối là `ttc-ldt`.
- Trong `ttc-ldt`, hai bidForm tạo phần lớn list rỗng là:
  - `DTRR`: `4294` list rỗng.
  - `CHCT`: `2159` list rỗng.
- Nhóm `detail` có tỷ lệ rỗng thấp hơn `ttc-ldt`, nhưng một list không rỗng thường có nhiều contract hơn:
  - `604` list không rỗng tạo `1332` contract.
- Nhóm `ttc-vk-adb` rỗng toàn bộ trong lần chạy này, nhưng số lượng chỉ có `6`, nên không ảnh hưởng nhiều tới tổng thời gian.

## Rủi ro

- Đây là thống kê theo dữ liệu runtime ngày `2026-06-07`.
- Khi payload ngày chạy thay đổi, tỷ lệ rỗng theo nhóm có thể thay đổi.

