import { basename, extname } from "path";

export const YCKT_SELECTION_MODES = Object.freeze({
  legacy: "legacy",
  compare: "compare",
  primaryYckt: "primary-yckt"
});

export const YCKT_ALLOWED_SOURCE_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".doc",
  ".xlsx",
  ".zip",
  ".rar",
  ".7z"
]);

export const YCKT_ARCHIVE_EXTENSIONS = new Set([".zip", ".rar", ".7z"]);

export const YCKT_FILE_ROLE_PRIORITY = Object.freeze({
  fileTech: 100,
  file: 80,
  attachFiles: 55,
  sharedFiles: 20,
  filePaint: 5,
  fileDesign: 5,
  unknown: 10,
  archiveEntry: 60
});

const YCKT_KEYWORDS = [
  "chuong v",
  "chuong 5",
  "chuongv",
  "chuong5",
  "yeu cau ky thuat",
  "yeu cau ve ky thuat",
  "yeucaukythuat",
  "yeucauvekythuat",
  "yeu cau ve kt",
  "yeu cau kt",
  "yc ky thuat",
  "chi dan ky thuat",
  "chidan ky thuat",
  "tieu chuan ky thuat",
  "tieuchuankythuat",
  "dieu khoan tham chieu",
  "yckt",
  "tckt"
];

const NON_YCKT_FILE_KEYWORDS = [
  "ban ve",
  "bv",
  "bvtk",
  "bvkt",
  "thiet ke",
  "ho so thiet ke",
  "hstk",
  "bvtc",
  "cad",
  "qd",
  "quyet dinh",
  "phe duyet",
  "tham dinh",
  "tien do",
  "de cuong",
  "to chuc xay dung",
  "du toan"
];

const SHORT_KEYWORDS = new Set(["bv", "qd", "yckt", "tckt", "bvtk", "bvkt", "hstk", "bvtc"]);
const EMBEDDED_YCKT_KEYWORDS = new Set(["yckt", "tckt"]);
const DISALLOWED_AUTO_ROLES = new Set(["filePaint", "fileDesign"]);
const ROLE_KEYS = new Set(["fileTech", "file", "attachFiles", "sharedFiles", "filePaint"]);

export function normalizeTextForYckt(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function keywordMatches({ normalized, tokens }, keyword) {
  const normalizedKeyword = normalizeTextForYckt(keyword);
  const compactKeyword = normalizedKeyword.replace(/\s+/g, "");
  if (SHORT_KEYWORDS.has(compactKeyword)) {
    return tokens.has(compactKeyword)
      || (EMBEDDED_YCKT_KEYWORDS.has(compactKeyword) && [...tokens].some((token) => token.includes(compactKeyword)));
  }
  return ` ${normalized} `.includes(` ${normalizedKeyword} `) || tokens.has(compactKeyword);
}

function matchingKeywords(value, keywords) {
  const normalized = normalizeTextForYckt(value);
  const context = {
    normalized,
    tokens: new Set(normalized.split(" ").filter(Boolean))
  };
  return keywords.filter((keyword) => keywordMatches(context, keyword));
}

export function ycktFileNameOnly(value) {
  return String(value ?? "").split(/[\\/]/).filter(Boolean).at(-1) ?? "";
}

export function safeYcktFileName(value, fallback = "file") {
  const base = basename(String(value || fallback)).replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_").trim();
  return base || fallback;
}

export function getYcktFileExtension(fileName) {
  return extname(String(fileName ?? "")).toLowerCase();
}

export function isYcktArchiveExtension(ext) {
  return YCKT_ARCHIVE_EXTENSIONS.has(String(ext ?? "").toLowerCase());
}

export function isYcktAllowedSourceExtension(ext) {
  return YCKT_ALLOWED_SOURCE_EXTENSIONS.has(String(ext ?? "").toLowerCase());
}

export function isValidYcktFileId(value) {
  const normalized = String(value ?? "").trim();
  return normalized !== "" && !["id", "fileid", "undefined", "null"].includes(normalized.toLowerCase());
}

export function normalizeYcktRole(role) {
  const normalized = String(role ?? "");
  return normalized.startsWith("fileDesign") ? "fileDesign" : normalized;
}

export function ycktRolePriority(role) {
  return YCKT_FILE_ROLE_PRIORITY[normalizeYcktRole(role)] ?? 0;
}

function roleKeyForObjectKey(key) {
  if (ROLE_KEYS.has(key)) {
    return key;
  }
  return String(key ?? "").startsWith("fileDesign") ? key : null;
}

function parseFormValue(value) {
  if (!value) {
    return { ok: false, parsed: null };
  }
  if (typeof value === "object") {
    return { ok: true, parsed: value };
  }
  try {
    return { ok: true, parsed: JSON.parse(value) };
  } catch {
    return { ok: false, parsed: null };
  }
}

function coerceArray(value) {
  if (Array.isArray(value)) {
    return value;
  }
  return value === undefined || value === null ? [] : [value];
}

function generatedFileName(fileId) {
  return `${fileId}.bin`;
}

function pushRole(entry, role, path) {
  if (role && !entry.sourceRoles.includes(role)) {
    entry.sourceRoles.push(role);
  }
  if (path && !entry.sourcePaths.includes(path)) {
    entry.sourcePaths.push(path);
  }
  if (!entry.primarySourceRole || ycktRolePriority(role) > ycktRolePriority(entry.primarySourceRole)) {
    entry.primarySourceRole = role;
  }
}

function pushDeclaredName(entry, fileName) {
  if (fileName && !entry.declaredFileNames.includes(fileName)) {
    entry.declaredFileNames.push(fileName);
  }
}

function isGeneratedDeclaredName(fileId, fileName) {
  const safeName = safeYcktFileName(fileName, "").toLowerCase();
  const safeId = String(fileId ?? "").toLowerCase();
  return !safeName || safeName === safeId || safeName === `${safeId}.bin`;
}

function pushFile(entriesById, role, rawFile, path) {
  if (!rawFile) {
    return;
  }

  const fileId = String(typeof rawFile === "string" ? rawFile : rawFile.fileId).trim();
  if (!isValidYcktFileId(fileId)) {
    return;
  }

  const declaredName = typeof rawFile === "object" && rawFile.fileName
    ? String(rawFile.fileName).trim()
    : generatedFileName(fileId);
  const existing = entriesById.get(fileId);
  if (existing) {
    pushRole(existing, role, path);
    pushDeclaredName(existing, declaredName);
    if (isGeneratedDeclaredName(existing.fileId, existing.fileName) && !isGeneratedDeclaredName(fileId, declaredName)) {
      existing.fileName = declaredName;
    }
    return;
  }

  const entry = {
    fileId,
    fileName: declaredName,
    declaredFileNames: [],
    sourceRoles: [],
    sourcePaths: [],
    primarySourceRole: null
  };
  pushRole(entry, role, path);
  pushDeclaredName(entry, declaredName);
  entriesById.set(fileId, entry);
}

function pushFilesByRole(entriesById, role, value, path) {
  for (const item of coerceArray(value)) {
    pushFile(entriesById, role, item, path);
  }
}

function collectRoleFiles(parsed) {
  const entriesById = new Map();

  function visit(value, path) {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    if (!value || typeof value !== "object") {
      return;
    }

    if (value.fileId && value.fileName) {
      pushFile(entriesById, "unknown", value, path);
    }

    for (const [key, child] of Object.entries(value)) {
      const role = roleKeyForObjectKey(key);
      const childPath = `${path}.${key}`;
      if (role) {
        pushFilesByRole(entriesById, role, child, childPath);
      }
      visit(child, childPath);
    }
  }

  visit(parsed, "formValue");
  return [...entriesById.values()];
}

function packageKeyForRecord(row, sourceGroup, rowIndex) {
  return String(row?.notifyNo || row?.notifyId || row?.id || `${sourceGroup}-${rowIndex}`);
}

function selectionReason(prefix, value) {
  return `${prefix}:${value}`;
}

export function classifyYcktFileName(value, { primarySourceRole = null, sourceRoles = [] } = {}) {
  const selectedNameForScoring = ycktFileNameOnly(value);
  const positiveSignals = matchingKeywords(selectedNameForScoring, YCKT_KEYWORDS);
  const negativeSignals = matchingKeywords(selectedNameForScoring, NON_YCKT_FILE_KEYWORDS);
  const normalizedRoleName = normalizeYcktRole(primarySourceRole);
  const normalizedSourceRoles = (Array.isArray(sourceRoles) ? sourceRoles : [sourceRoles])
    .map(normalizeYcktRole)
    .filter(Boolean);
  const disallowedRole = [normalizedRoleName, ...normalizedSourceRoles]
    .find((role) => DISALLOWED_AUTO_ROLES.has(role));
  const selectionReasons = [
    ...positiveSignals.map((signal) => selectionReason("positive", signal)),
    ...negativeSignals.map((signal) => selectionReason("negative", signal))
  ];

  if (disallowedRole) {
    return {
      selectionStatus: "rejected",
      selectionConfidence: "low",
      selectionReasons: [...selectionReasons, selectionReason("role", disallowedRole)],
      selectedNameForScoring,
      positiveSignals,
      negativeSignals,
      positiveName: positiveSignals.length > 0,
      negativeName: negativeSignals.length > 0
    };
  }

  if (positiveSignals.length > 0 && negativeSignals.length > 0) {
    return {
      selectionStatus: "ambiguous",
      selectionConfidence: "ambiguous",
      selectionReasons,
      selectedNameForScoring,
      positiveSignals,
      negativeSignals,
      positiveName: true,
      negativeName: true
    };
  }

  if (positiveSignals.length > 0) {
    return {
      selectionStatus: "selected",
      selectionConfidence: "high",
      selectionReasons,
      selectedNameForScoring,
      positiveSignals,
      negativeSignals,
      positiveName: true,
      negativeName: false
    };
  }

  return {
    selectionStatus: "quarantined",
    selectionConfidence: "low",
    selectionReasons: [...selectionReasons, "missing_positive_signal"],
    selectedNameForScoring,
    positiveSignals,
    negativeSignals,
    positiveName: false,
    negativeName: negativeSignals.length > 0
  };
}

function selectedSourceName(entry) {
  return entry.remoteFileName
    || entry.fileName
    || (Array.isArray(entry.declaredFileNames) ? entry.declaredFileNames.find(Boolean) : null)
    || "";
}

export function scoreYcktSourceCandidate(entry) {
  const sourceRoles = Array.isArray(entry.sourceRoles) && entry.sourceRoles.length > 0
    ? entry.sourceRoles
    : [entry.primarySourceRole ?? "unknown"];
  const primarySourceRole = entry.primarySourceRole
    ?? sourceRoles.slice().sort((left, right) => ycktRolePriority(right) - ycktRolePriority(left))[0]
    ?? "unknown";
  const hasFileTechRole = sourceRoles.map(normalizeYcktRole).includes("fileTech");
  const highestKnownRoleScore = Math.max(...sourceRoles.map(ycktRolePriority), 0);
  const roleScore = highestKnownRoleScore > 0 ? highestKnownRoleScore : 10;
  const classification = classifyYcktFileName(selectedSourceName(entry), { primarySourceRole, sourceRoles });
  const ext = getYcktFileExtension(entry.remoteFileName || entry.fileName || "");
  const extensionScore = isYcktAllowedSourceExtension(ext) ? 10 : 0;
  const positiveScore = classification.positiveName ? 30 : 0;
  const negativePenalty = classification.negativeName ? 120 : 0;
  const score = roleScore + extensionScore + positiveScore - negativePenalty;
  const selectedByFileTechRole = hasFileTechRole && classification.selectionStatus === "quarantined" && !classification.negativeName;
  const decision = classification.selectionStatus === "selected" || selectedByFileTechRole
    ? "candidate"
    : classification.selectionStatus === "ambiguous"
      ? "ambiguous_pdf_selection"
      : classification.selectionStatus === "rejected"
        ? "skipped_by_role"
        : classification.negativeName
          ? "skipped_by_filename_score"
          : "low_confidence_candidate";

  return {
    candidateScore: score,
    candidateDecision: decision,
    primarySourceRole,
    sourceRoles,
    positiveName: classification.positiveName,
    negativeName: classification.negativeName,
    selectionStatus: selectedByFileTechRole ? "selected" : classification.selectionStatus,
    selectionConfidence: selectedByFileTechRole ? "high" : classification.selectionConfidence,
    selectionReasons: selectedByFileTechRole
      ? [...classification.selectionReasons, selectionReason("role", "fileTech")]
      : classification.selectionReasons,
    selectedNameForScoring: classification.selectedNameForScoring,
    contentValidationStatus: "not_checked"
  };
}

export function sourceTypeForYcktFileName(fileName) {
  const ext = getYcktFileExtension(fileName);
  if (isYcktArchiveExtension(ext)) {
    return "archive";
  }
  if (ext === ".pdf") {
    return "pdf";
  }
  return "other";
}

function mapCandidateBase(entry, context) {
  const scored = scoreYcktSourceCandidate(entry);
  const fileExt = getYcktFileExtension(entry.fileName);
  return {
    packageKey: context.packageKey,
    packageId: context.packageId,
    sourceGroup: context.sourceGroup,
    sourcePhase: context.sourcePhase,
    notifyNo: context.notifyNo,
    dtoId: context.dtoId,
    chapterCode: context.chapterCode,
    formCode: context.formCode,
    fileId: entry.fileId,
    fileName: entry.fileName,
    declaredFileNames: entry.declaredFileNames,
    primarySourceRole: scored.primarySourceRole,
    sourceRoles: scored.sourceRoles,
    sourcePaths: entry.sourcePaths,
    fileExt,
    sourceType: sourceTypeForYcktFileName(entry.fileName),
    ...scored
  };
}

export function collectYcktCandidatesFromRecord(row, {
  sourceGroup,
  allowedChapterCodes,
  rowIndex = 0
} = {}) {
  const stats = {
    sourceRows: 1,
    parsedFormValue: 0,
    parseFailed: 0,
    skippedByChapter: 0,
    files: 0
  };
  const candidates = [];
  const chapterCodes = allowedChapterCodes ?? new Set();
  const dtos = row?.hsmt?.bidoInvBiddingDTO ?? [];
  const packageKey = packageKeyForRecord(row, sourceGroup, rowIndex);

  if (!Array.isArray(dtos)) {
    return { candidates, stats };
  }

  for (const dto of dtos) {
    const chapterCode = String(dto?.chapterCode ?? "");
    if (chapterCodes.size > 0 && !chapterCodes.has(chapterCode)) {
      stats.skippedByChapter += 1;
      continue;
    }

    const parsed = parseFormValue(dto?.formValue);
    if (!parsed.ok) {
      stats.parseFailed += 1;
      continue;
    }

    stats.parsedFormValue += 1;
    const fileEntries = collectRoleFiles(parsed.parsed);
    stats.files += fileEntries.length;
    for (const entry of fileEntries) {
      candidates.push(mapCandidateBase(entry, {
        packageKey,
        packageId: row?.id ?? row?.notifyId ?? packageKey,
        sourceGroup,
        sourcePhase: chapterCode === "P1" ? "P1" : chapterCode === "P2" ? "P2" : chapterCode || null,
        notifyNo: row?.notifyNo ?? null,
        dtoId: dto?.id ?? null,
        chapterCode: dto?.chapterCode ?? null,
        formCode: dto?.formCode ?? null
      }));
    }
  }

  return { candidates, stats };
}

export function rankYcktCandidates(candidates) {
  return [...candidates].sort((left, right) => {
    const scoreDiff = (right.candidateScore ?? 0) - (left.candidateScore ?? 0);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    const roleDiff = ycktRolePriority(right.primarySourceRole) - ycktRolePriority(left.primarySourceRole);
    if (roleDiff !== 0) {
      return roleDiff;
    }
    return String(left.fileName).localeCompare(String(right.fileName));
  });
}

export function buildYcktSelectionPlan(candidates, { limit = 0 } = {}) {
  const byPackage = new Map();
  for (const candidate of candidates) {
    const packageKey = candidate.packageKey || candidate.notifyNo || candidate.packageId || "unknown";
    if (!byPackage.has(packageKey)) {
      byPackage.set(packageKey, []);
    }
    byPackage.get(packageKey).push(candidate);
  }

  const allSelectionRows = [...byPackage.entries()].map(([packageKey, rows]) => {
    const ranked = rankYcktCandidates(rows);
    const downloadCandidates = ranked.filter((candidate) => candidate.candidateDecision === "candidate");
    const primaryCandidate = downloadCandidates[0] ?? null;
    return {
      packageKey,
      packageId: primaryCandidate?.packageId ?? ranked[0]?.packageId ?? packageKey,
      notifyNo: primaryCandidate?.notifyNo ?? ranked[0]?.notifyNo ?? null,
      selectedFileId: primaryCandidate?.fileId ?? null,
      selectedFileName: primaryCandidate?.fileName ?? null,
      selectedScore: primaryCandidate?.candidateScore ?? null,
      selectedReasons: primaryCandidate?.selectionReasons ?? [],
      sourcePhase: primaryCandidate?.sourcePhase ?? ranked[0]?.sourcePhase ?? null,
      sourceGroup: primaryCandidate?.sourceGroup ?? ranked[0]?.sourceGroup ?? null,
      candidateCount: ranked.length,
      downloadCandidateCount: downloadCandidates.length,
      candidates: downloadCandidates,
      skippedCandidates: ranked.filter((candidate) => candidate.candidateDecision !== "candidate")
    };
  }).sort((left, right) => String(left.packageKey).localeCompare(String(right.packageKey)));

  const selectionRows = limit > 0 ? allSelectionRows.slice(0, limit) : allSelectionRows;
  const selectedPackageKeys = new Set(selectionRows.map((row) => row.packageKey));
  const candidateRows = rankYcktCandidates(candidates)
    .filter((candidate) => selectedPackageKeys.has(candidate.packageKey));

  return {
    candidateRows,
    selectionRows,
    totalPackages: allSelectionRows.length,
    limitedPackages: selectionRows.length
  };
}

export function compareLegacyAndYcktSelections(legacyFiles, selectionRows) {
  const legacyByPackage = new Map();
  for (const file of legacyFiles) {
    const packageKey = file.notifyNo || file.packageKey || "unknown";
    if (!legacyByPackage.has(packageKey)) {
      legacyByPackage.set(packageKey, []);
    }
    legacyByPackage.get(packageKey).push(file);
  }

  return selectionRows.map((row) => {
    const legacyRows = legacyByPackage.get(row.packageKey) ?? [];
    return {
      packageKey: row.packageKey,
      notifyNo: row.notifyNo,
      legacyFileCount: legacyRows.length,
      legacyFileIds: legacyRows.map((file) => file.fileId),
      selectedFileId: row.selectedFileId,
      selectedFileName: row.selectedFileName,
      selectedScore: row.selectedScore,
      selectedInLegacy: row.selectedFileId ? legacyRows.some((file) => file.fileId === row.selectedFileId) : false,
      downloadCandidateCount: row.downloadCandidateCount,
      candidateCount: row.candidateCount
    };
  });
}
