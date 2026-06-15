# Giải thích chênh lệch Contract PO 28k và 3k

## Mục tiêu

- Kiểm tra vì sao luồng 4 cũ có khoảng `28k` detail Contract PO, còn cơ chế mới chỉ có khoảng `3k`.
- Xác nhận liệu cả hai có thật sự dùng cùng tập `notifyNo` hay không.

## Kết quả kiểm tra

- Log cơ chế cũ:
  - `searchRecords=9,992`
  - `notifyNos=5,787`
  - `contractsFound=28,789`
  - `detailFetched=28,789`
- Log cơ chế mới:
  - `sourceRecords=10,000`
  - `notifyNos=10,000`
  - `contractsFound=3,279`
  - `detailFetched=3,279`
- Trong cơ chế mới:
  - Có `10,000` dòng list Contract PO.
  - Chỉ `2,244` `notifyNo` có contract.
  - Có `7,756` `notifyNo` trả về mảng rỗng `[]`.
  - Tổng contract từ list là `3,279`.
  - Một `notifyNo` có thể trả về nhiều contract, cao nhất trong lần kiểm tra là `61`.

## Nguyên nhân chính

- Hai cơ chế không dùng cùng một tập dữ liệu đầu vào.
- Cơ chế cũ dùng smart-search riêng của luồng 4, tập này có vẻ đã nghiêng về dữ liệu có Contract PO/Hồ sơ.
- Cơ chế mới dùng `src/data/json/02-smart-search/clean/filtered.json` từ luồng 2, đây là metadata gói thầu tổng quát hơn.
- `notifyNo` chỉ là khoá tra cứu sang endpoint Contract PO, không đảm bảo gói thầu đó có hồ sơ/hợp đồng.

## Bằng chứng mẫu

- Một list gzip mới có kích thước `22 bytes` giải nén ra:
  - `[]`
- Điều đó cho thấy request vẫn thành công và vẫn là gzip thật, nhưng gói thầu đó không có Contract PO trả về.

## Kết luận

- Cơ chế cũ không phải `10,000 notifyNo` giống cơ chế mới.
- Cơ chế cũ chỉ có `5,787 notifyNo`, nhưng là tập giàu Contract PO nên sinh ra `28,789` detail.
- Cơ chế mới có `10,000 notifyNo`, nhưng phần lớn là gói thầu không có Contract PO nên chỉ sinh ra `3,279` detail.
- Nếu muốn so tuyệt đối công bằng, cần chạy cả hai cơ chế trên cùng một danh sách `notifyNo`.

## Xác minh

- Đây là tác vụ phân tích dữ liệu/log, không thay đổi code.
- Không chạy test vì không có thay đổi hành vi.
