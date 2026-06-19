const PAYLOAD_TYPE = "hsmt-yckt-processed-files";
const PAYLOAD_VERSION = 1;

const SUCCESS_OCR_STATUSES = new Set([
  "ocr_completed",
  "ocr_skipped_existing_text",
  "ocr_reused_existing"
]);

function hasValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== "";
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeParseJson(value) {
  if (!hasValue(value)) {
    return null;
  }
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function isImportableYcktDownloadRow(row) {
  return row?.status === "selected" &&
    row?.selectionStatus === "selected" &&
    row?.contentValidationStatus === "valid_pdf" &&
    hasValue(row?.notifyNo) &&
    hasValue(row?.fileId) &&
    hasValue(row?.selectedPdfPath) &&
    hasValue(row?.selectedPdfSha256);
}

export function isSuccessfulYcktOcrRow(row) {
  return SUCCESS_OCR_STATUSES.has(row?.ocrStatus) &&
    hasValue(row?.fileId) &&
    (hasValue(row?.packageKey) || hasValue(row?.notifyNo));
}

export function ycktManifestKey(row) {
  const packageKey = row?.packageKey ?? row?.packageId ?? row?.notifyNo;
  if (!hasValue(packageKey) || !hasValue(row?.fileId)) {
    return null;
  }
  return `${packageKey}::${row.fileId}`;
}

export function buildYcktOcrResultIndex(rows = []) {
  const index = new Map();
  for (const row of rows) {
    if (!isSuccessfulYcktOcrRow(row)) {
      continue;
    }
    const keys = [
      ycktManifestKey(row),
      hasValue(row?.notifyNo) && hasValue(row?.fileId) ? `${row.notifyNo}::${row.fileId}` : null
    ].filter(Boolean);
    for (const key of keys) {
      if (!index.has(key)) {
        index.set(key, row);
      }
    }
  }
  return index;
}

export function findYcktOcrResultForDownloadRow(ocrIndex, row) {
  if (!ocrIndex) {
    return null;
  }
  const keys = [
    ycktManifestKey(row),
    hasValue(row?.notifyNo) && hasValue(row?.fileId) ? `${row.notifyNo}::${row.fileId}` : null
  ].filter(Boolean);
  for (const key of keys) {
    const ocrRow = ocrIndex.get(key);
    if (ocrRow) {
      return ocrRow;
    }
  }
  return null;
}

export function mapYcktDownloadRowToFileTaiLieuItem(row, {
  ocrRow = null,
  pdfValidation = null,
  ocrPdfValidation = null
} = {}) {
  if (!isImportableYcktDownloadRow(row)) {
    throw new Error("YCKT download row is not importable.");
  }

  const item = {
    packageKey: row.packageKey ?? null,
    packageId: row.packageId ?? null,
    notifyNo: row.notifyNo,
    sourceGroup: row.sourceGroup ?? null,
    sourcePhase: row.sourcePhase ?? null,
    chapterCode: row.chapterCode ?? null,
    dtoId: row.dtoId ?? null,
    fileId: row.fileId,
    fileName: row.fileName ?? row.remoteFileName ?? null,
    remoteFileName: row.remoteFileName ?? null,
    fileExt: row.fileExt ?? null,
    primarySourceRole: row.primarySourceRole ?? null,
    sourceRoles: asArray(row.sourceRoles),
    sourcePaths: asArray(row.sourcePaths),
    candidateScore: row.candidateScore ?? null,
    selectionConfidence: row.selectionConfidence ?? null,
    selectionReasons: asArray(row.selectionReasons),
    sourceType: row.sourceType ?? null,
    sourcePath: row.sourcePath ?? null,
    sourceSha256: row.sourceSha256 ?? null,
    selectedPdfPath: row.selectedPdfPath,
    selectedPdfSha256: row.selectedPdfSha256,
    bytes: row.bytes ?? pdfValidation?.size ?? null,
    downloadMethod: row.downloadMethod ?? null,
    downloadAttempts: row.downloadAttempts ?? null,
    contentValidationStatus: row.contentValidationStatus ?? null,
    localPdfValidation: pdfValidation ?? null
  };

  if (ocrRow) {
    item.ocr = {
      ocrStatus: ocrRow.ocrStatus ?? null,
      ocrPdfPath: ocrRow.ocrPdfPath ?? null,
      ocrPdfSha256: ocrRow.ocrPdfSha256 ?? null,
      ocrProfile: ocrRow.ocrProfile ?? null,
      pdfTextClassification: ocrRow.pdfTextClassification ?? null,
      pageCount: ocrRow.pageCount ?? null,
      textCharCount: ocrRow.textCharCount ?? null,
      processedAt: ocrRow.processedAt ?? null,
      localOcrPdfValidation: ocrPdfValidation ?? null
    };
  } else {
    item.ocr = null;
  }

  return item;
}

function fileSortKey(item) {
  return [
    item.sourcePhase ?? "",
    String(999999 - Number(item.candidateScore ?? 0)).padStart(6, "0"),
    item.fileName ?? "",
    item.fileId
  ].join("|");
}

export function groupYcktFileTaiLieuItemsByNotifyNo(downloadRows = [], ocrRows = [], options = {}) {
  const ocrIndex = buildYcktOcrResultIndex(ocrRows);
  const groups = new Map();

  for (const row of downloadRows) {
    if (!isImportableYcktDownloadRow(row)) {
      continue;
    }
    const ocrRow = findYcktOcrResultForDownloadRow(ocrIndex, row);
    const item = mapYcktDownloadRowToFileTaiLieuItem(row, {
      ocrRow,
      pdfValidation: options.pdfValidations?.get(row.selectedPdfPath) ?? null,
      ocrPdfValidation: ocrRow?.ocrPdfPath ? options.pdfValidations?.get(ocrRow.ocrPdfPath) ?? null : null
    });
    const tbmtId = String(row.notifyNo);
    if (!groups.has(tbmtId)) {
      groups.set(tbmtId, []);
    }
    groups.get(tbmtId).push(item);
  }

  for (const items of groups.values()) {
    items.sort((left, right) => fileSortKey(left).localeCompare(fileSortKey(right)));
  }

  return groups;
}

export function buildHoSoMoiThauFileTaiLieuPayload({
  tbmtId,
  files,
  existingValue = null,
  importedAt = new Date(),
  sourceFiles = {}
}) {
  if (!hasValue(tbmtId)) {
    throw new Error("tbmtId is required to build HoSoMoiThau FileTaiLieu payload.");
  }
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("At least one processed YCKT file is required.");
  }

  const existingJson = safeParseJson(existingValue);
  const previousFileTaiLieu = existingJson?.type === PAYLOAD_TYPE
    ? existingJson.previousFileTaiLieu ?? null
    : existingValue ?? null;

  return {
    type: PAYLOAD_TYPE,
    version: PAYLOAD_VERSION,
    tbmtId: String(tbmtId),
    importedAt: importedAt instanceof Date ? importedAt.toISOString() : String(importedAt),
    sourceFiles: {
      downloadManifest: sourceFiles.downloadManifest ?? null,
      ocrResults: sourceFiles.ocrResults ?? null
    },
    processedYcktFiles: files,
    previousFileTaiLieu
  };
}
