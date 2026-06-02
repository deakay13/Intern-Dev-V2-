# So sánh fresh run lấy gzip ngày 2026-05-29

## Mục tiêu

- So sánh lần chạy mới nhất sau khi đã xoá lại JSON/GZIP runtime với lần chạy trước đó.
- Kiểm tra tốc độ 3 luồng:
  - Lấy token.
  - Scan bulk gzip và tách nhóm API.
  - Lấy detail gzip theo 3 nhóm `ttc-ldt`, `ttc-vk-adb`, `detail`.
- Đánh giá hiện tại đã tối ưu nhất chưa cho mục tiêu tải gzip nhanh nhất có thể.
- Kiểm tra cách lưu gzip: tải gzip có sẵn từ endpoint hay tự nén lại.

## Cấu hình lúc chạy mới nhất

- Log bulk: `src/data/log/bulk-gzip-2026-05-29T06-37-34-481Z.log`.
- Log detail: `src/data/log/detail-gzip-2026-05-29T06-44-21-809Z.log`.
- Cấu hình detail trong log:
  - `groupParallelism`: `3`.
  - `concurrencyPerGroup`: `1`.
  - `requestDelayMs`: `800`.
  - `requestTimeoutMs`: `60000`.
  - `retryDelayMs`: `30000`.
  - `maxAttempts`: `12`.
  - `cooldownMs`: `180000`.
  - `cooldownEveryFailures`: `3`.
  - `forceRefresh`: `false`.

## Kết quả lần chạy mới nhất

- Luồng bulk gzip:
  - Số page: `200`.
  - Số record: `10000`.
  - Thời gian: `33.046 giây`, tương đương `0.551 phút`.
  - Tốc độ: `302.608 record/giây`.
  - Tốc độ page: `6.052 page/giây`.
  - Kết quả chia nhóm:
    - `ttc-ldt.json`: `8089` record.
    - `detail.json`: `1907` record.
    - `ttc-vk-adb.json`: `4` record.

- Luồng detail gzip:
  - Tổng record: `10000`.
  - Fetched: `10000`.
  - Skipped: `0`.
  - Failed: `0`.
  - Tổng thời gian: `10799.545 giây`, tương đương `179.992 phút`, khoảng `3 giờ`.
  - Tốc độ tổng: `0.926 record/giây`.
  - Nhóm `ttc-vk-adb`:
    - Record: `4`.
    - Thời gian: `4.500 giây`.
    - Tốc độ: `0.889 record/giây`.
    - Failed: `0`.
  - Nhóm `detail`:
    - Record: `1907`.
    - Thời gian: `2368.386 giây`, tương đương `39.473 phút`.
    - Tốc độ: `0.805 record/giây`.
    - Failed: `0`.
  - Nhóm `ttc-ldt`:
    - Record: `8089`.
    - Thời gian: `10799.522 giây`, tương đương `179.992 phút`.
    - Tốc độ: `0.749 record/giây`.
    - Failed: `0`.

## So sánh với lần chạy trước đó

- Lần chạy trước đó dùng log:
  - Bulk: `src/data/log/bulk-gzip-2026-05-29T02-06-47-985Z.log`.
  - Detail: `src/data/log/detail-gzip-2026-05-29T02-08-26-170Z.log`.

- Bulk gzip:
  - Lần trước: `40.267 giây` cho `10000` record.
  - Lần mới nhất: `33.046 giây` cho `10000` record.
  - Lần mới nhất nhanh hơn khoảng `7.221 giây`.
  - Tỷ lệ cải thiện khoảng `17.9%`.
  - Tốc độ tăng từ `248.342 record/giây` lên `302.608 record/giây`.
  - Kết luận: luồng bulk hiện tại rất nhanh và đã đủ tốt cho 10.000 record đầu.

- Detail gzip tổng:
  - Lần trước: `9175.420 giây`, tương đương `152.924 phút`.
  - Lần mới nhất: `10799.545 giây`, tương đương `179.992 phút`.
  - Lần mới nhất chậm hơn khoảng `1624.125 giây`, tương đương `27.069 phút`.
  - Tỷ lệ chậm hơn khoảng `17.7%`.
  - Tốc độ giảm từ `1.090 record/giây` xuống `0.926 record/giây`.
  - Kết luận: luồng detail mới nhất không nhanh hơn; nó ổn định vì `failed = 0`, nhưng bị kéo chậm bởi timeout, reset kết nối và cooldown.

- Nhóm `ttc-ldt`:
  - Lần trước: `8083` record, `152.923 phút`.
  - Lần mới nhất: `8089` record, `179.992 phút`.
  - Đây là nhóm nghẽn chính vì chiếm phần lớn record và chạy lâu nhất.
  - Lần mới nhất chậm hơn chủ yếu do nhiều tín hiệu mạng xấu hơn.

- Nhóm `detail`:
  - Lần trước: `1914` record, `35.904 phút`.
  - Lần mới nhất: `1907` record, `39.473 phút`.
  - Số record ít hơn nhưng thời gian vẫn tăng, cho thấy endpoint trong lần mới nhất phản hồi kém ổn định hơn.

- Nhóm `ttc-vk-adb`:
  - Lần trước: `3` record, `3.498 giây`.
  - Lần mới nhất: `4` record, `4.500 giây`.
  - Nhóm này quá nhỏ, không ảnh hưởng đáng kể tới tổng thời gian.

## Lý do lần mới nhất chậm hơn ở detail

- Có nhiều lỗi mạng hơn:
  - `ETIMEDOUT`.
  - `ECONNRESET`.
- Có cooldown ở cả hai nhóm lớn:
  - `ttc-ldt`.
  - `detail`.
- Riêng `ttc-ldt` có nhiều đợt cooldown trên cùng một số record khó tải.
- Cấu hình hiện tại ưu tiên an toàn:
  - Mỗi nhóm chạy song song cùng lúc.
  - Nhưng bên trong mỗi nhóm chỉ chạy `1` request tại một thời điểm.
  - Có delay `800ms` giữa các request.
  - Có cooldown `180000ms` sau nhiều tín hiệu lỗi liên tiếp.
- Vì vậy kết quả rất sạch: `10000/10000`, `failed = 0`, nhưng chưa phải cấu hình nhanh nhất.

## Đánh giá tối ưu

- Luồng lấy token:
  - Nhanh, không phải nút nghẽn.
  - Không cần tối ưu thêm ở thời điểm này.

- Luồng bulk gzip:
  - Nhanh và ổn.
  - `200` page trong khoảng `33 giây` là tốt.
  - Chưa thấy cần tăng concurrency cho bulk vì phần này đã nhỏ so với detail.

- Luồng detail gzip:
  - Chưa tối ưu nhất nếu mục tiêu là nhanh nhất.
  - Đang tối ưu theo hướng an toàn và ít fail.
  - Nút nghẽn chính là `ttc-ldt`.
  - Muốn nhanh hơn cần tăng concurrency bên trong từng nhóm, nhưng phải đo lại vì endpoint có thể chặn hoặc reset nhiều hơn.

## Kiểm tra gzip tải về hay tự nén

- Tool đang gửi request có hỗ trợ `accept-encoding: gzip`.
- Nếu response từ endpoint có header `content-encoding: gzip`, tool giữ nguyên buffer gzip từ endpoint và ghi xuống file `.gz`.
- Nếu endpoint trả JSON thường, tool sẽ tự nén JSON đó thành gzip trước khi lưu để bảo đảm output luôn là `.gz`.
- Vì vậy hành vi hiện tại là:
  - Ưu tiên lưu gzip có sẵn từ endpoint.
  - Chỉ tự nén lại khi endpoint không trả gzip.
- Rủi ro còn lại:
  - Log hiện tại chưa thống kê số lượng response thật sự có `content-encoding: gzip` theo từng nhóm.
  - Do đó chưa thể kết luận bằng số liệu rằng 100% file `.gz` là gzip gốc từ endpoint.

## Đề xuất tiếp theo

- Ưu tiên 1: thêm thống kê gzip vào detail log.
  - Đếm `content-encoding: gzip`.
  - Đếm response không gzip nhưng đã tự nén lại.
  - Ghi theo từng group: `ttc-ldt`, `detail`, `ttc-vk-adb`.
  - Khi đó có thể trả lời chính xác bao nhiêu file là gzip tải sẵn từ endpoint.

- Ưu tiên 2: hỗ trợ concurrency riêng cho từng nhóm detail.
  - Thêm env:
    - `DETAIL_GROUP_CONCURRENCY_TTC_LDT=2`.
    - `DETAIL_GROUP_CONCURRENCY_DETAIL=2`.
    - `DETAIL_GROUP_CONCURRENCY_TTC_VK_ADB=1`.
  - Giữ `ttc-vk-adb = 1` vì nhóm này rất nhỏ.
  - Test lại với `DETAIL_REQUEST_DELAY_MS=500` trước, sau đó mới thử `200`.
  - Lý do: lần mới nhất đã có timeout/reset; giảm delay quá mạnh có thể làm endpoint bất ổn hơn.

- Ưu tiên 3: giữ cơ chế retry/cooldown nhưng ghi log rõ hơn.
  - Số lần retry theo group.
  - Số lần cooldown theo group.
  - Tổng thời gian mất cho cooldown.
  - Các record chậm nhất.

- Ưu tiên 4: không cần chunk thủ công ở thời điểm này.
  - Hiện tại 3 group đã chạy song song.
  - Chunk chỉ hữu ích nếu cần resume thủ công hoặc giới hạn theo batch.
  - Với mục tiêu nhanh nhất, concurrency theo group quan trọng hơn chunk.

## Kết luận

- Lần chạy mới nhất đã hoàn tất sạch:
  - Bulk: `10000` record.
  - Detail: `10000/10000`.
  - Failed: `0`.
- Bulk mới nhất nhanh hơn lần trước khoảng `17.9%`.
- Detail mới nhất chậm hơn lần trước khoảng `17.7%`.
- Nguyên nhân chính là mạng/endpoint không ổn định hơn, làm phát sinh retry và cooldown.
- Hiện tại chưa phải cấu hình nhanh nhất cho detail; đây là cấu hình an toàn.
- Bước tối ưu hợp lý tiếp theo là thêm concurrency riêng theo group và thêm thống kê gzip thật sự từ endpoint vào log.
