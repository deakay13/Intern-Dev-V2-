import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildHoSoMoiThauFileTaiLieuPayload,
  buildYcktOcrResultIndex,
  findYcktOcrResultForDownloadRow,
  groupYcktFileTaiLieuItemsByNotifyNo,
  isImportableYcktDownloadRow,
  mapYcktDownloadRowToFileTaiLieuItem
} from "../src/db/hsmtYcktFileMapper.js";
import {
  buildSelectHoSoMoiThauByTbmtIdSql,
  buildUpdateHoSoMoiThauFileTaiLieuSql
} from "../src/db/importHsmtYcktFiles.js";

function selectedPdfRow(overrides = {}) {
  return {
    packageKey: "IB2600154533",
    packageId: "IB2600154533",
    notifyNo: "IB2600154533",
    sourceGroup: "detail",
    sourcePhase: "P1",
    chapterCode: "P1",
    dtoId: "dto-1",
    fileId: "file-1",
    fileName: "Yeu cau ky thuat.pdf",
    remoteFileName: "Yeu cau ky thuat.pdf",
    primarySourceRole: "fileTech",
    sourceRoles: ["fileTech"],
    sourcePaths: ["formValue.fileTech"],
    candidateScore: 140,
    selectionStatus: "selected",
    selectionConfidence: "high",
    selectionReasons: ["positive:yeu cau ky thuat"],
    fileExt: ".pdf",
    sourceType: "pdf",
    status: "selected",
    sourcePath: "selected-source/file.pdf",
    selectedPdfPath: "selected-pdf/file.pdf",
    sourceSha256: "source-hash",
    selectedPdfSha256: "pdf-hash",
    bytes: 123,
    downloadMethod: "downloaded",
    downloadAttempts: 1,
    contentValidationStatus: "valid_pdf",
    ...overrides
  };
}

test("isImportableYcktDownloadRow accepts only selected valid local PDF candidates", () => {
  assert.equal(isImportableYcktDownloadRow(selectedPdfRow()), true);
  assert.equal(isImportableYcktDownloadRow(selectedPdfRow({ status: "downloaded" })), false);
  assert.equal(isImportableYcktDownloadRow(selectedPdfRow({ contentValidationStatus: "invalid_pdf_magic" })), false);
  assert.equal(isImportableYcktDownloadRow(selectedPdfRow({ selectedPdfPath: null })), false);
  assert.equal(isImportableYcktDownloadRow(selectedPdfRow({ selectedPdfSha256: null })), false);
});

test("mapYcktDownloadRowToFileTaiLieuItem keeps selected PDF and successful OCR metadata", () => {
  const row = selectedPdfRow();
  const ocrRow = {
    packageKey: row.packageKey,
    notifyNo: row.notifyNo,
    fileId: row.fileId,
    ocrStatus: "ocr_completed",
    ocrPdfPath: "ocr-pdf/file.ocr.pdf",
    ocrPdfSha256: "ocr-hash",
    ocrProfile: "ocrmypdf",
    pdfTextClassification: "text_complete",
    pageCount: 2,
    textCharCount: 250,
    processedAt: "2026-06-19T00:00:00.000Z"
  };

  const item = mapYcktDownloadRowToFileTaiLieuItem(row, {
    ocrRow,
    pdfValidation: { valid: true, size: 123, sha256: "pdf-hash" },
    ocrPdfValidation: { valid: true, size: 456, sha256: "ocr-hash" }
  });

  assert.equal(item.notifyNo, row.notifyNo);
  assert.equal(item.fileId, row.fileId);
  assert.equal(item.selectedPdfPath, "selected-pdf/file.pdf");
  assert.equal(item.ocr.ocrStatus, "ocr_completed");
  assert.equal(item.ocr.ocrPdfPath, "ocr-pdf/file.ocr.pdf");
  assert.equal(item.localPdfValidation.valid, true);
  assert.equal(item.ocr.localOcrPdfValidation.valid, true);
});

test("OCR result index matches rows by packageKey or notifyNo and ignores failed OCR", () => {
  const row = selectedPdfRow();
  const index = buildYcktOcrResultIndex([
    { packageKey: row.packageKey, fileId: row.fileId, ocrStatus: "ocr_failed" },
    { notifyNo: row.notifyNo, fileId: row.fileId, ocrStatus: "ocr_skipped_existing_text", ocrPdfPath: "ocr.pdf" }
  ]);

  const ocr = findYcktOcrResultForDownloadRow(index, row);
  assert.equal(ocr.ocrStatus, "ocr_skipped_existing_text");
  assert.equal(ocr.ocrPdfPath, "ocr.pdf");
});

test("groupYcktFileTaiLieuItemsByNotifyNo groups importable files by HoSoMoiThau tbmtId", () => {
  const groups = groupYcktFileTaiLieuItemsByNotifyNo([
    selectedPdfRow({ notifyNo: "IB1", fileId: "a", candidateScore: 100 }),
    selectedPdfRow({ notifyNo: "IB1", fileId: "b", candidateScore: 150 }),
    selectedPdfRow({ notifyNo: "IB2", fileId: "c" }),
    selectedPdfRow({ notifyNo: "IB3", fileId: "d", status: "downloaded" })
  ]);

  assert.equal(groups.size, 2);
  assert.equal(groups.get("IB1").length, 2);
  assert.equal(groups.get("IB1")[0].fileId, "b");
  assert.equal(groups.get("IB2")[0].fileId, "c");
  assert.equal(groups.has("IB3"), false);
});

test("buildHoSoMoiThauFileTaiLieuPayload preserves previous FileTaiLieu across reruns", () => {
  const importedAt = new Date("2026-06-19T00:00:00.000Z");
  const first = buildHoSoMoiThauFileTaiLieuPayload({
    tbmtId: "IB1",
    files: [mapYcktDownloadRowToFileTaiLieuItem(selectedPdfRow({ notifyNo: "IB1" }))],
    existingValue: "{\"raw\":true}",
    importedAt,
    sourceFiles: { downloadManifest: "manifest.ndjson", ocrResults: "ocr.ndjson" }
  });
  const second = buildHoSoMoiThauFileTaiLieuPayload({
    tbmtId: "IB1",
    files: [mapYcktDownloadRowToFileTaiLieuItem(selectedPdfRow({ notifyNo: "IB1", fileId: "file-2" }))],
    existingValue: JSON.stringify(first),
    importedAt
  });

  assert.equal(first.type, "hsmt-yckt-processed-files");
  assert.equal(first.tbmtId, "IB1");
  assert.equal(first.processedYcktFiles.length, 1);
  assert.equal(first.previousFileTaiLieu, "{\"raw\":true}");
  assert.equal(second.previousFileTaiLieu, "{\"raw\":true}");
  assert.equal(second.processedYcktFiles[0].fileId, "file-2");
});

test("HoSoMoiThau YCKT import SQL targets FileTaiLieu by tbmtId", () => {
  const config = { schema: "dbo" };
  const selectSql = buildSelectHoSoMoiThauByTbmtIdSql(config);
  const updateSql = buildUpdateHoSoMoiThauFileTaiLieuSql(config);

  assert.match(selectSql, /FROM \[dbo\]\.\[HoSoMoiThau\]/);
  assert.match(selectSql, /WHERE \[tbmtId\] = @tbmtId/);
  assert.match(updateSql, /UPDATE \[dbo\]\.\[HoSoMoiThau\]/);
  assert.match(updateSql, /SET \[FileTaiLieu\] = @fileTaiLieu/);
  assert.match(updateSql, /WHERE \[tbmtId\] = @tbmtId/);
});
