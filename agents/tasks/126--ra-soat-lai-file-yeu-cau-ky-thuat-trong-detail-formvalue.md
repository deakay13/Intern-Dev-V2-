# Báo cáo rà soát lại file Yêu cầu kỹ thuật trong HSMT detail

## Mục tiêu

Rà soát lại toàn bộ nhóm `detail` trong HSMT vì các file `Yêu cầu kỹ thuật` không nằm ở `bidInvContractorOfflineDTO`, mà nằm trong `bidoInvBiddingDTO.formValue`.

## Nguyên nhân kết quả trước chưa đúng

Lần kiểm tra trước chỉ xét các field attachment trong `bidInvContractorOfflineDTO`.

Với nhóm `detail`, các file kỹ thuật nằm trong:

```text
bidoInvBiddingDTO[].formValue.fileTech.fileName
```

`formValue` là chuỗi JSON nên phải parse sâu mới thấy file.

## Nguồn dữ liệu

- `src/data/json/05-hsmt/extracted/detail.json`

## Output đã tạo

- `src/data/json/05-hsmt/extracted/detail-technical-requirement-attachment-files.json`
- `src/data/json/05-hsmt/extracted/detail-technical-requirement-attachment-files-summary.json`

## Kết quả

- Số dòng HSMT detail: 1890.
- Số `bidoInvBiddingDTO.formValue` parse được: 2123.
- Số formValue lỗi parse: 0.
- Số file attachment kỹ thuật tìm được: 152.
- Số `notifyNo` có file kỹ thuật: 152.
- Tất cả nằm ở path:

```text
formValue.fileTech.fileName
```

## Thống kê định dạng

- `.docx`: 86.
- `.pdf`: 52.
- `.doc`: 8.
- `.xlsx`: 3.
- `.rar`: 2.
- `.zip`: 1.

## Thống kê biến thể tên

- `Yêu cầu kỹ thuật` / `Yeu cau ky thuat`: 125.
- `YCKT`: 22.
- Chỉ chứa `kỹ thuật`: 3.
- `YC kỹ thuật`: 1.
- `Thông số kỹ thuật` / `TSKT`: 1.

## Xác minh các notifyNo người dùng nêu

- `IB2600109157`: `mau03.Yêu cầu kỹ thuật-26gt08.pdf`.
- `IB2600110480`: `Mẫu số 03.Yêu cầu kỹ thuật.docx`.
- `IB2600125125`: `2026.04.09 _ PL1 - Yeu cau ky thuat chung (Phat hanh).docx`.

## Rủi ro còn lại

- Kiểm tra này chỉ xác định tên file trong JSON đã giải nén, chưa tải binary file thật.
- `ttc-vk-adb` chưa có gzip nên chưa rà soát được nhóm đó.
