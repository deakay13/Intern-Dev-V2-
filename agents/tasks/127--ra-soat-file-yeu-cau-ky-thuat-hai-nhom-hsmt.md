# Báo cáo rà soát file Yêu cầu kỹ thuật trong 2 nhóm HSMT

## Mục tiêu

Rà soát toàn bộ 2 nhóm HSMT đã có dữ liệu (`detail`, `ttc-ldt`) để thống kê số file attachment có tên liên quan `Yêu cầu kỹ thuật`.

## Nguồn dữ liệu

- `src/data/json/05-hsmt/extracted/detail.json`
- `src/data/json/05-hsmt/extracted/ttc-ldt.json`

## Cách rà soát

- Parse toàn bộ `bidoInvBiddingDTO[].formValue`.
- Tìm các field tên file thật:
  - `fileName`
  - `filename`
  - `originalFileName`
  - `briefFileName`
  - `otherFileName`
  - `decisionFileName`
- Kiểm tra thêm attachment trong `bidInvContractorOfflineDTO`.
- Chỉ tính các tên file khớp biến thể:
  - `Yêu cầu kỹ thuật`
  - `Yêu cầu về kỹ thuật`
  - `Yeu cau ky thuat`
  - `YC kỹ thuật`
  - `YCKT`
  - `Thông số kỹ thuật` / `TSKT`
  - tên chỉ chứa `kỹ thuật`

## Output

- `src/data/json/05-hsmt/extracted/technical-requirement-attachment-files-2-groups.json`
- `src/data/json/05-hsmt/extracted/technical-requirement-attachment-files-2-groups-summary.json`

## Kết quả tổng

- Tổng file attachment kỹ thuật: 1876.
- Tổng `notifyNo` có file kỹ thuật: 1228.

## Theo nhóm

### detail

- Số dòng nguồn: 1890.
- Parse `formValue`: 2123.
- Lỗi parse: 0.
- File kỹ thuật: 152.
- `notifyNo` có file kỹ thuật: 152.
- Tất cả nằm ở `formValue.fileTech.fileName`.

Định dạng:

- `.docx`: 86.
- `.pdf`: 52.
- `.doc`: 8.
- `.xlsx`: 3.
- `.rar`: 2.
- `.zip`: 1.

### ttc-ldt

- Số dòng nguồn: 1950.
- Parse `formValue`: 20113.
- Lỗi parse: 0.
- File kỹ thuật: 1724.
- `notifyNo` có file kỹ thuật: 1076.

Định dạng:

- `.pdf`: 1168.
- `.docx`: 421.
- `.doc`: 95.
- `.rar`: 32.
- `.zip`: 4.
- `.xlsx`: 3.
- `.xls`: 1.

## Tổng định dạng 2 nhóm

- `.pdf`: 1220.
- `.docx`: 507.
- `.doc`: 103.
- `.rar`: 34.
- `.xlsx`: 6.
- `.zip`: 5.
- `.xls`: 1.

## Rủi ro còn lại

- Chưa rà soát `ttc-vk-adb` vì nhóm này chưa có gzip/output.
- Kết quả là tên file trong JSON HSMT, chưa tải binary file thật.
