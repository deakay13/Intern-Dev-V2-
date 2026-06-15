# Báo cáo tải file Yêu cầu kỹ thuật HSMT bằng fileId

## Mục tiêu

Tạo hướng tải binary file `Yêu cầu kỹ thuật` từ JSON HSMT bằng endpoint:

```text
http://localhost:1234/api/download/file/browser/public?fileId=
```

## Kết luận kỹ thuật

- JSON HSMT có đủ `fileId` đi kèm `fileName`.
- Ví dụ:
  - `IB2600109157`: `fileName = mau03.Yêu cầu kỹ thuật-26gt08.pdf`, `fileId = 96d2ab1b-c3ca-4db2-bb51-f8389fe753f5`.
  - `IB2600110480`: `fileName = Mẫu số 03.Yêu cầu kỹ thuật.docx`, `fileId = eaff20cf-7040-4537-911f-49f4574b8be1`.
  - `IB2600125125`: `fileName = 2026.04.09 _ PL1 - Yeu cau ky thuat chung (Phat hanh).docx`, `fileId = 54fa5517-71a8-45ce-8915-ac8cee4ffe9b`.
- Gọi endpoint không kèm runtime headers trả `403 Forbidden`.
- Gọi endpoint có runtime headers/cookie từ `src/data/json/01-auth/runtime-token.json` trả `200` và binary file.

## Thay đổi đã thực hiện

- Thêm cấu hình:
  - `FILE_DOWNLOAD_BROWSER_PUBLIC_URL`
  - `HSMT_FILE_DOWNLOAD_CONCURRENCY`
  - `HSMT_FILE_DOWNLOAD_DELAY_MS`
  - `HSMT_FILE_DOWNLOAD_FORCE_REFRESH`
- Thêm output path:
  - `OUTPUT_PATHS.hsmtExtractedDir`
  - `OUTPUT_PATHS.hsmtFileDir`
- Thêm script:
  - `src/scan/downloadHsmtTechnicalFiles.js`
- Thêm npm script:
  - `scan:gzip:hsmt:files`
- Thêm test:
  - `test/downloadHsmtTechnicalFiles.test.js`
- Cập nhật:
  - `.env.example`
  - `README.md`

## Cách lọc file để tải

- Chỉ lấy object file có cả:
  - `fileName`
  - `fileId` dạng UUID hợp lệ
- Tên file phải khớp biến thể `Yêu cầu kỹ thuật`, `YCKT`, `TSKT`, `kỹ thuật`.
- Giới hạn chapter theo yêu cầu:
  - `detail`: `chapterCode = P1`
  - `ttc-ldt`: `chapterCode = P2`

## Kết quả dry-run

```text
Tổng file có thể tải: 1094
detail: 152 file
ttc-ldt: 942 file
```

Định dạng:

```text
pdf: 692
docx: 302
doc: 64
rar: 32
xlsx: 3
zip: 1
```

## Kiểm chứng tải thật

Đã chạy:

```powershell
npm run scan:gzip:hsmt:files -- --limit=1
```

Kết quả:

- Downloaded: 1.
- Failed: 0.
- Endpoint trả binary file thành công khi dùng runtime headers.

## Cách chạy

Chỉ lập danh sách:

```powershell
npm run scan:gzip:hsmt:files -- --dry-run
```

Tải thử N file:

```powershell
npm run scan:gzip:hsmt:files -- --limit=10
```

Tải toàn bộ:

```powershell
npm run scan:gzip:hsmt:files
```

## Output

- Danh sách file:
  - `src/data/json/05-hsmt/files/technical-requirement-files.json`
- Manifest:
  - `src/data/json/05-hsmt/files/technical-requirement-files-manifest.json`
- File tải về:
  - `src/data/json/05-hsmt/files/{group}/{notifyNo}/{fileName}__{fileId}.{ext}`

## Kiểm chứng test

- `node --check src/scan/downloadHsmtTechnicalFiles.js`: pass.
- `npm run scan:gzip:hsmt:files -- --dry-run`: pass.
- `npm run scan:gzip:hsmt:files -- --limit=1`: pass.
- `npm test -- test/downloadHsmtTechnicalFiles.test.js`: pass.
- `npm test`: pass 59/59.

## Rủi ro còn lại

- `runtime-token.json` phải còn cookie/session hợp lệ; hết session sẽ bị `403`.
- `ttc-vk-adb` chưa có HSMT gzip/output nên chưa tải file nhóm đó.
