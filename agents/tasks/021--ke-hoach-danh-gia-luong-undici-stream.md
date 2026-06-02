# Kế hoạch đánh giá luồng undici stream so với luồng gzip hiện tại

## Mục tiêu

- Đánh giá luồng mới dùng `undici.Pool`, stream, `zlib.createGunzip()` và `fs.createWriteStream`.
- So sánh với luồng hiện tại đang chạy tốt:
  - `pnpm run auth:token`.
  - `pnpm run scan:gzip:bulk`.
  - `pnpm run scan:gzip:details`.
  - `pnpm run scan:gzip:extract`.
- Trả lời rõ:
  - Luồng mới có khả quan không.
  - Có nhanh hơn không.
  - Nhanh hơn ở phần nào.
  - Có đáng đổi kiến trúc hiện tại không.

## Hiện trạng luồng hiện tại

- Luồng hiện tại đã đo full fresh:
  - Auth: rất nhỏ.
  - Bulk gzip: khoảng `19.188 giây`.
  - Detail gzip full fresh: `20.056 phút`.
  - Extract gzip: khoảng `6.024 giây`.
  - Tổng chính: khoảng `20.4 phút`.
- Cấu hình chạy ổn:
  - `DETAIL_REQUEST_DELAY_MS=300`.
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_GROUP_PARALLELISM=3`.
- Kết quả:
  - `10000/10000`.
  - `failed=0`.

## Nhận định ban đầu về luồng mới

- `undici.Pool` có khả năng tốt hơn native `http/https` hiện tại ở phần connection reuse.
- Stream gzip qua `zlib.createGunzip()` có thể giảm RAM peak vì không cần giữ toàn bộ buffer response trước khi giải nén.
- `fs.createWriteStream` phù hợp cho file lớn như PDF hoặc JSON lớn.
- Tuy nhiên với detail gzip hiện tại, nút nghẽn lớn nhất có vẻ là endpoint/rate limit, không phải CPU/RAM.
- Vì vậy luồng mới có khả quan, nhưng chưa chắc nhanh hơn nhiều ở detail nếu server vẫn giới hạn request.

## Giả thuyết cần kiểm chứng

- Giả thuyết 1: `undici.Pool` giúp giảm overhead kết nối, nhất là khi gọi nhiều request detail.
- Giả thuyết 2: stream giải nén giúp giảm RAM khi xử lý bulk/detail/extract lớn.
- Giả thuyết 3: tăng tốc metadata/bulk có thể có, nhưng bulk hiện chỉ khoảng 19 giây nên lợi ích tổng thể nhỏ.
- Giả thuyết 4: detail vẫn bị chi phối bởi rate limit nên tốc độ tốt nhất có thể không vượt xa cấu hình `300ms + concurrency 3`.
- Giả thuyết 5: luồng PDF/file nặng sẽ hưởng lợi nhiều nhất từ stream ghi thẳng SSD.

## Phạm vi đánh giá

- Không thay ngay luồng production hiện tại.
- Tạo prototype riêng, ví dụ:
  - `src/scan/experimental/undiciBulkStream.js`.
  - `src/scan/experimental/undiciDetailStream.js`.
  - `src/scan/experimental/undiciDownloadQueue.js`.
- Không ghi DB ở phase benchmark.
- Không thay đổi schema hoặc mapper.
- Không trộn logic SQL vào scan/detail.

## Chỉ số cần đo

- Thời gian tổng:
  - Auth.
  - Bulk metadata.
  - Detail gzip.
  - Extract/gộp JSON.
  - PDF/file nặng nếu có.

- Tốc độ:
  - Page/giây cho bulk.
  - Record/giây cho detail.
  - MB/giây cho PDF/file.

- Độ ổn định:
  - Số lỗi `ECONNRESET`.
  - Số lỗi `ETIMEDOUT`.
  - Số response HTML `<!DOCTYPE`.
  - Số HTTP 429/500 nếu có.
  - Số retry.
  - Số cooldown.
  - Failed cuối job.

- Tài nguyên máy:
  - Peak RSS memory.
  - CPU trung bình.
  - File descriptor/socket đang mở.
  - Dung lượng ghi SSD.

- Tính đúng dữ liệu:
  - Tổng record.
  - Count theo group.
  - Số file `.gz`.
  - Số JSON giải nén hợp lệ.
  - Hash hoặc sample compare giữa luồng cũ và mới.

## Thiết kế benchmark công bằng

- Cùng một `.env`.
- Cùng `PAGE_START`, `PAGE_END`, `PAGE_SIZE`.
- Cùng ngày chạy, càng sát thời điểm càng tốt.
- Trước mỗi lần full fresh:
  - Xoá `.json` và `.gz` runtime.
  - Giữ log.
- Chạy mỗi cấu hình ít nhất 3 lần:
  - Lần 1: warm-up, có thể bỏ khỏi kết luận.
  - Lần 2 và 3: lấy trung bình.
- Nếu endpoint bị chặn ở một lần, ghi nhận riêng, không trộn vào tốc độ trung bình sạch.

## Baseline cần giữ

- Baseline hiện tại:
  - Bulk: `19.188 giây`.
  - Detail full fresh: `20.056 phút`.
  - Extract: `6.024 giây`.
  - Failed: `0`.

- Cấu hình baseline:
  - `DETAIL_REQUEST_DELAY_MS=300`.
  - `DETAIL_CONCURRENCY_PER_GROUP=3`.
  - `DETAIL_GROUP_PARALLELISM=3`.
  - `RETRY_DELAY_MS=30000`.
  - `DETAIL_COOLDOWN_MS=180000`.

## Kế hoạch áp dụng vào luồng hiện tại

- Phần 1: thay HTTP client trước, chưa đổi logic:
  - Dùng `undici.Pool` thay `http/https.request`.
  - Vẫn lưu gzip như hiện tại.
  - Vẫn validate JSON.
  - Mục tiêu: đo riêng lợi ích connection pooling.
  - Có thể áp dụng ngay vào luồng hiện tại vì chỉ thay gateway HTTP dùng chung.

- Phần 2: stream write cho PDF/Word/RAR/file nặng:
  - Áp dụng sau nếu cần tải file nặng như PDF, Word, RAR hoặc ZIP.
  - Không đưa vào thay đổi hiện tại của luồng gzip JSON.
  - Lý do: luồng hiện tại đang tải gzip JSON nhỏ hơn nhiều so với file tài liệu, lợi ích stream write chưa phải ưu tiên chính.

- Phần 3: thêm stream decode cho bulk/detail nếu cần giảm RAM:
  - `undici` response body stream.
  - Pipe qua `zlib.createGunzip()`.
  - Parse JSON sau khi stream xong.
  - Ghi `.gz` raw nếu endpoint trả gzip.
  - Mục tiêu: đo RAM và tốc độ bulk.
  - Có thể áp dụng ngay sau phần 1 nếu benchmark cho thấy RAM hoặc tốc độ giải nén là vấn đề.

- Phần 4: thử early exit metadata:
  - Chỉ áp dụng khi payload thật sự sort mới nhất trước.
  - Cần danh sách ID cũ từ DB hoặc file snapshot.
  - Khi gặp record trùng liên tiếp hoặc điều kiện trùng đáng tin, dừng page tiếp theo.
  - Mục tiêu: giảm số page phải tải nếu chạy hằng ngày.
  - Có thể áp dụng ngay vào `scan:gzip:bulk` sau khi xác nhận payload sort mới nhất đúng.

## Điều kiện để kết luận luồng mới đáng thay

- Đáng thay nếu thỏa một trong các điều kiện:
  - Detail full fresh nhanh hơn ít nhất `20%` mà `failed=0`.
  - Số lỗi mạng/retry không tăng đáng kể.
  - Peak RAM giảm rõ ràng khi extract hoặc tải file nặng.
  - PDF/file download ổn định hơn và ít tốn RAM hơn.
  - Early exit giảm đáng kể số page trong job hằng ngày.

- Chưa đáng thay nếu:
  - Tốc độ chỉ nhanh hơn dưới `10%`.
  - Lỗi `ECONNRESET`, `ETIMEDOUT`, HTML block tăng.
  - Code phức tạp hơn nhưng không giảm thời gian tổng.
  - Endpoint vẫn là nút nghẽn chính.

## Rủi ro kiến trúc

- `Promise.all` cho 3 API là hợp lý, nhưng bên trong từng group vẫn cần concurrency limit.
- Không nên dùng `Promise.all` không giới hạn cho toàn bộ record/file.
- Early exit chỉ đúng nếu API sort mới nhất ổn định và dữ liệu cũ đủ tin cậy.
- Stream JSON parse phức tạp hơn buffer parse; nếu response chỉ vài MB thì lợi ích không lớn.
- PDF/file nặng nên tách queue riêng, không chạy chung pool với detail JSON.

## Kế hoạch triển khai kiểm chứng

- Giai đoạn 1: đo baseline lại một lần.
  - Chạy full fresh luồng hiện tại.
  - Ghi log tổng hợp.

- Giai đoạn 2: prototype `undici.Pool` cho bulk/detail.
  - Giữ payload, retry, cooldown, concurrency như cũ.
  - So sánh detail full fresh với baseline.

- Giai đoạn 3: prototype stream decode cho bulk/detail nếu cần.
  - Đo RAM và thời gian.
  - Vì bulk/extract đang rất nhanh, chỉ thay nếu có lợi rõ.

- Giai đoạn 4: prototype early exit cho metadata.
  - Xác nhận sort mới nhất.
  - So ID với dữ liệu cũ.
  - Dừng tải page tiếp theo khi gặp điều kiện trùng đáng tin.

- Giai đoạn 5: quyết định.
  - Nếu detail không nhanh hơn đáng kể, chỉ giữ thay đổi nào giúp ổn định hoặc giảm RAM.
  - Nếu detail nhanh và ổn định, đưa vào luồng chính.
  - Nếu early exit đúng và giảm page, thêm vào bulk hằng ngày.
  - Stream tải PDF/Word/RAR để lại cho phase tải tài liệu nặng, không gộp vào phase gzip JSON.

## Kết luận ban đầu

- Luồng mới khả quan nhất ở 3 phần có thể áp dụng vào luồng hiện tại:
  - Connection pooling bằng `undici.Pool`.
  - Stream decode bằng `zlib.createGunzip()` nếu cần giảm RAM.
  - Early exit cho metadata nếu payload sort mới nhất ổn định.
- Với detail gzip, khả năng nhanh hơn có nhưng phải đo vì endpoint/rate limit đang là nút nghẽn chính.
- Với bulk metadata, lợi ích tổng thời gian có thể nhỏ vì baseline đã khoảng 19 giây.
- Early exit có thể rất giá trị cho job chạy hằng ngày, nhưng cần đảm bảo sort mới nhất và điều kiện trùng đủ chắc.
- Stream tải PDF/Word/RAR/file nặng sẽ áp dụng sau nếu cần tải tài liệu, không ưu tiên trong luồng gzip JSON hiện tại.
