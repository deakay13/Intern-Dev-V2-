import crypto from "crypto";
import { createReadStream, createWriteStream } from "fs";
import fs from "fs/promises";
import { execFile } from "child_process";
import { dirname, join } from "path";
import { promisify } from "util";
import { Readable, Transform, Writable } from "stream";
import { pipeline } from "stream/promises";
import { FILE_DOWNLOAD_URLS, OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import { runWithConcurrency, safeGroupFileName, writeJson, writeNdjson } from "./gzipSupport.js";
import { extractSelectedArchivePdf } from "./hsmtArchiveExtractor.js";
import {
  getYcktFileExtension,
  isYcktAllowedSourceExtension,
  isYcktArchiveExtension,
  safeYcktFileName,
  scoreYcktSourceCandidate,
  sourceTypeForYcktFileName
} from "./hsmtYcktFileSelector.js";

const execFileAsync = promisify(execFile);
const PDF_MAGIC = Buffer.from("%PDF-");

function toSafePositiveInt(value, fallback = 1) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function toSafeNonNegativeInt(value, fallback = 0) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export function ycktDownloadOutputPaths(baseDir = OUTPUT_PATHS.hsmtFileDir) {
  return {
    selectionDir: join(baseDir, "selection"),
    cacheDir: join(baseDir, "cache"),
    downloadDir: join(baseDir, "download"),
    selectedSourceDir: join(baseDir, "selected-source"),
    selectedPdfDir: join(baseDir, "selected-pdf"),
    tmpDir: join(baseDir, "tmp"),
    candidateFile: join(baseDir, "selection", "yckt-file-candidates.ndjson"),
    selectionManifestFile: join(baseDir, "selection", "yckt-file-selection-manifest.ndjson"),
    selectionCompareFile: join(baseDir, "selection", "yckt-file-compare.ndjson"),
    remoteInfoCacheFile: join(baseDir, "cache", "yckt-remote-info-cache.json"),
    downloadManifestFile: join(baseDir, "download", "yckt-download-manifest.ndjson"),
    downloadFailuresFile: join(baseDir, "download", "yckt-download-failures.ndjson"),
    downloadSkipsFile: join(baseDir, "download", "yckt-download-skips.ndjson"),
    downloadJournalFile: join(baseDir, "download", "yckt-download-journal.ndjson")
  };
}

export function buildYcktDownloadUrl(fileId, baseUrl = FILE_DOWNLOAD_URLS.browserPublic) {
  const rawBaseUrl = String(baseUrl ?? "");
  const url = new URL(rawBaseUrl);
  if (url.search || rawBaseUrl.includes("?")) {
    url.searchParams.set("fileId", fileId);
    return url.toString();
  }
  return `${rawBaseUrl.replace(/\/+$/, "")}/${encodeURIComponent(fileId)}`;
}

export function parseContentDispositionFileName(headerValue) {
  if (!headerValue) {
    return null;
  }

  const filenameStar = String(headerValue).match(/(?:^|;)\s*filename\*\s*=\s*([^;]+)/i);
  if (filenameStar) {
    const rawValue = filenameStar[1].trim().replace(/^"|"$/g, "");
    const encoded = rawValue.match(/^[^']*'[^']*'(.*)$/)?.[1] ?? rawValue;
    try {
      return decodeURIComponent(encoded);
    } catch {
      return encoded;
    }
  }

  const filename = String(headerValue).match(/(?:^|;)\s*filename\s*=\s*("[^"]+"|[^;]+)/i);
  if (!filename) {
    return null;
  }

  const rawValue = filename[1].trim().replace(/^"|"$/g, "");
  try {
    return decodeURIComponent(rawValue);
  } catch {
    return rawValue;
  }
}

function parseOptionalContentLength(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function ycktDownloadHeaders(runtime) {
  const headers = { ...(runtime?.headers ?? {}) };
  delete headers["content-length"];
  headers.accept = "application/octet-stream,*/*";
  return headers;
}

async function sleep(ms) {
  if (ms <= 0) {
    return;
  }
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function fileSize(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

export async function inspectPdfFile(filePath) {
  const size = await fileSize(filePath);
  if (size < PDF_MAGIC.length) {
    return { valid: false, size, magic: null, reason: "invalid_pdf_magic" };
  }

  const handle = await fs.open(filePath, "r");
  try {
    const magic = Buffer.alloc(PDF_MAGIC.length);
    await handle.read(magic, 0, magic.length, 0);
    return {
      valid: magic.equals(PDF_MAGIC),
      size,
      magic: magic.toString("ascii"),
      reason: magic.equals(PDF_MAGIC) ? null : "invalid_pdf_magic"
    };
  } finally {
    await handle.close();
  }
}

export async function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  await pipeline(createReadStream(filePath), new Writable({
    write(chunk, _encoding, callback) {
      hash.update(chunk);
      callback();
    }
  }));
  return hash.digest("hex");
}

async function responseBodyStream(response) {
  if (response?.body) {
    return typeof response.body.getReader === "function" ? Readable.fromWeb(response.body) : Readable.from(response.body);
  }

  if (typeof response?.arrayBuffer === "function") {
    return Readable.from([Buffer.from(await response.arrayBuffer())]);
  }

  throw new Error("Download response has no body");
}

export async function streamResponseToFile(response, destPath, { requirePdf = false } = {}) {
  const partPath = `${destPath}.part`;
  const hash = crypto.createHash("sha256");
  let size = 0;

  await fs.mkdir(dirname(destPath), { recursive: true });
  await fs.rm(partPath, { force: true });

  try {
    const meter = new Transform({
      transform(chunk, _encoding, callback) {
        size += chunk.length;
        hash.update(chunk);
        callback(null, chunk);
      }
    });
    await pipeline(await responseBodyStream(response), meter, createWriteStream(partPath, { flags: "wx" }));

    if (size <= 0) {
      throw new Error("Downloaded file is empty");
    }

    const validation = requirePdf
      ? await inspectPdfFile(partPath)
      : { valid: true, size, magic: null, reason: null };
    if (!validation.valid) {
      const error = new Error(validation.reason);
      error.reason = validation.reason;
      throw error;
    }

    await fs.rename(partPath, destPath);
    return {
      size,
      sha256: hash.digest("hex"),
      validation
    };
  } catch (error) {
    await fs.rm(partPath, { force: true });
    throw error;
  }
}

async function copyFileAtomic(sourcePath, destPath) {
  const partPath = `${destPath}.part`;
  await fs.mkdir(dirname(destPath), { recursive: true });
  await fs.rm(partPath, { force: true });
  try {
    await fs.copyFile(sourcePath, partPath);
    await fs.rename(partPath, destPath);
  } catch (error) {
    await fs.rm(partPath, { force: true });
    throw error;
  }
}

function isGeneratedFileName(entry, ext = getYcktFileExtension(entry?.fileName)) {
  const fileName = safeYcktFileName(entry?.fileName, "").toLowerCase();
  const fileId = String(entry?.fileId ?? "").toLowerCase();
  return !ext || ext === ".bin" || fileName === fileId || fileName === `${fileId}.bin`;
}

function cachedRemoteInfoFor(entry, remoteInfoCache) {
  const cached = remoteInfoCache?.[entry.fileId];
  if (!cached?.fileName || !cached?.fileExt) {
    return null;
  }
  return {
    ...entry,
    fileName: cached.fileName,
    fileExt: cached.fileExt,
    remoteFileName: cached.remoteFileName ?? cached.fileName,
    remoteSize: cached.remoteSize ?? null
  };
}

export async function resolveYcktRemoteFileInfo({
  entry,
  runtime = null,
  fetchFn = globalThis.fetch,
  fileUrl = FILE_DOWNLOAD_URLS.browserPublic,
  remoteInfoCache = {},
  useRemoteInfoCache = true,
  headTimeoutMs = SCAN_CONFIG.hsmtFileHeadTimeoutMs
}) {
  const currentExt = getYcktFileExtension(entry.fileName);
  if (!isGeneratedFileName(entry, currentExt)) {
    return {
      ok: true,
      entry: {
        ...entry,
        fileExt: currentExt,
        remoteFileName: entry.remoteFileName ?? entry.fileName ?? null,
        remoteSize: entry.remoteSize ?? null
      }
    };
  }

  if (useRemoteInfoCache) {
    const cachedEntry = cachedRemoteInfoFor(entry, remoteInfoCache);
    if (cachedEntry) {
      return { ok: true, entry: cachedEntry, cacheHit: true };
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), headTimeoutMs);
  try {
    const response = await fetchFn(buildYcktDownloadUrl(entry.fileId, fileUrl), {
      method: "HEAD",
      headers: ycktDownloadHeaders(runtime),
      signal: controller.signal
    });

    if (!response.ok) {
      return {
        ok: false,
        reason: "file_info_failed",
        status: response.status
      };
    }

    const remoteFileName = parseContentDispositionFileName(response.headers?.get?.("content-disposition"));
    const remoteExt = getYcktFileExtension(remoteFileName);
    const remoteSize = parseOptionalContentLength(response.headers?.get?.("content-length"));
    const contentType = response.headers?.get?.("content-type") ?? "";
    if (remoteSize === 0 || contentType.includes("text/html") || !remoteExt) {
      return {
        ok: false,
        reason: "invalid_remote_file",
        contentType,
        remoteSize
      };
    }

    const resolved = {
      ...entry,
      fileName: remoteFileName,
      fileExt: remoteExt,
      remoteFileName,
      remoteSize
    };
    if (useRemoteInfoCache) {
      remoteInfoCache[entry.fileId] = {
        fileId: entry.fileId,
        fileName: remoteFileName,
        fileExt: remoteExt,
        remoteFileName,
        remoteSize,
        resolvedAt: new Date().toISOString()
      };
    }
    return { ok: true, entry: resolved, cacheHit: false };
  } catch (error) {
    return {
      ok: false,
      reason: "file_info_failed",
      error: error?.message ?? String(error)
    };
  } finally {
    clearTimeout(timeout);
  }
}

function selectedSourcePathFor(entry, paths) {
  const fileName = safeYcktFileName(
    entry.remoteFileName || entry.fileName,
    `${entry.fileId}${entry.fileExt || getYcktFileExtension(entry.fileName) || ".bin"}`
  );
  return join(
    paths.selectedSourceDir,
    `${safeGroupFileName(entry.packageKey || entry.notifyNo || "UNKNOWN")}__${safeGroupFileName(entry.fileId)}__${fileName}`
  );
}

function selectedPdfPathFor(entry, selectedPdfName, paths) {
  return join(
    paths.selectedPdfDir,
    `${safeGroupFileName(entry.packageKey || entry.notifyNo || "UNKNOWN")}__${safeGroupFileName(entry.fileId)}__${safeYcktFileName(selectedPdfName, "selected.pdf")}`
  );
}

async function downloadSourceFile({
  entry,
  sourcePath,
  sourceType,
  runtime,
  fetchFn,
  fileUrl,
  forceRefresh,
  delayMs,
  timeoutMs
}) {
  const requirePdf = sourceType === "pdf";
  if (!forceRefresh) {
    const existingSize = await fileSize(sourcePath);
    if (existingSize > 0) {
      const validation = requirePdf
        ? await inspectPdfFile(sourcePath)
        : { valid: true, size: existingSize, magic: null, reason: null };
      if (validation.valid) {
        return {
          ok: true,
          sourcePath,
          size: existingSize,
          sourceSha256: await sha256File(sourcePath),
          sourceValidation: validation,
          downloadMethod: "reused"
        };
      }
      await fs.rm(sourcePath, { force: true });
    }
  }

  await sleep(delayMs);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(buildYcktDownloadUrl(entry.fileId, fileUrl), {
      method: "GET",
      headers: ycktDownloadHeaders(runtime),
      signal: controller.signal
    });
    if (!response.ok) {
      const preview = typeof response.text === "function" ? await response.text().catch(() => "") : "";
      return {
        ok: false,
        reason: "download_failed",
        status: response.status,
        responsePreview: preview.slice(0, 200)
      };
    }

    const streamed = await streamResponseToFile(response, sourcePath, { requirePdf });
    return {
      ok: true,
      sourcePath,
      size: streamed.size,
      sourceSha256: streamed.sha256,
      sourceValidation: streamed.validation,
      downloadMethod: "downloaded",
      contentType: response.headers?.get?.("content-type") ?? null,
      contentDisposition: response.headers?.get?.("content-disposition") ?? null
    };
  } catch (error) {
    return {
      ok: false,
      reason: error?.reason ?? (error?.name === "AbortError" ? "download_timeout" : "download_failed"),
      error: error?.message ?? String(error)
    };
  } finally {
    clearTimeout(timeout);
  }
}

function isRetryableYcktDownloadFailure(result) {
  return result?.reason === "download_timeout"
    || result?.reason === "download_failed"
    || result?.status === 408
    || result?.status === 425
    || result?.status === 429
    || result?.status >= 500;
}

async function downloadSourceFileWithRetry({
  maxAttempts,
  retryDelayMs,
  logger,
  ...options
}) {
  const safeMaxAttempts = toSafePositiveInt(maxAttempts, 1);
  const safeRetryDelayMs = toSafeNonNegativeInt(retryDelayMs, 0);
  let attempt = 1;
  while (true) {
    const result = await downloadSourceFile(options);
    if (result.ok || attempt >= safeMaxAttempts || !isRetryableYcktDownloadFailure(result)) {
      return { ...result, attempts: attempt };
    }

    await logger?.warn?.("hsmt yckt file retry", {
      fileId: options.entry.fileId,
      fileName: options.entry.fileName,
      attempt,
      retryInMs: safeRetryDelayMs,
      reason: result.reason,
      status: result.status ?? null,
      error: result.error ?? null
    });
    attempt += 1;
    await sleep(safeRetryDelayMs);
  }
}

function buildAuditRow(entry, extra = {}) {
  return {
    packageKey: entry.packageKey ?? null,
    packageId: entry.packageId ?? null,
    notifyNo: entry.notifyNo ?? null,
    sourceGroup: entry.sourceGroup ?? null,
    sourcePhase: entry.sourcePhase ?? null,
    chapterCode: entry.chapterCode ?? null,
    dtoId: entry.dtoId ?? null,
    fileId: entry.fileId ?? null,
    fileName: entry.fileName ?? null,
    remoteFileName: entry.remoteFileName ?? null,
    primarySourceRole: entry.primarySourceRole ?? null,
    sourceRoles: entry.sourceRoles ?? [],
    sourcePaths: entry.sourcePaths ?? [],
    candidateScore: entry.candidateScore ?? null,
    candidateDecision: entry.candidateDecision ?? null,
    selectionStatus: entry.selectionStatus ?? null,
    selectionConfidence: entry.selectionConfidence ?? null,
    selectionReasons: entry.selectionReasons ?? [],
    selectedNameForScoring: entry.selectedNameForScoring ?? null,
    fileExt: entry.fileExt ?? getYcktFileExtension(entry.fileName),
    sourceType: entry.sourceType ?? sourceTypeForYcktFileName(entry.fileName),
    ...extra
  };
}

function isSelectionSkipReason(reason) {
  return [
    "ambiguous_pdf_selection",
    "low_confidence_candidate",
    "no_pdf_in_archive",
    "no_yckt_pdf_in_archive",
    "skipped_by_filename_score",
    "skipped_by_role",
    "unsupported_extension"
  ].includes(reason);
}

async function processYcktCandidate(candidate, context) {
  const {
    paths,
    runtime,
    fetchFn,
    execFileFn,
    fileUrl,
    remoteInfoCache,
    useRemoteInfoCache,
    forceRefresh,
    delayMs,
    timeoutMs,
    headTimeoutMs,
    archiveToolPath,
    archiveExtractTimeoutMs,
    maxAttempts,
    retryDelayMs,
    logger
  } = context;

  const remoteInfo = await resolveYcktRemoteFileInfo({
    entry: candidate,
    runtime,
    fetchFn,
    fileUrl,
    remoteInfoCache,
    useRemoteInfoCache,
    headTimeoutMs
  });
  if (!remoteInfo.ok) {
    return {
      ok: false,
      failure: buildAuditRow(candidate, {
        reason: remoteInfo.reason,
        status: remoteInfo.status ?? null,
        error: remoteInfo.error ?? null
      })
    };
  }

  const rescored = scoreYcktSourceCandidate(remoteInfo.entry);
  const entry = {
    ...remoteInfo.entry,
    ...rescored,
    fileExt: remoteInfo.entry.fileExt ?? getYcktFileExtension(remoteInfo.entry.fileName)
  };
  if (entry.candidateDecision !== "candidate") {
    return {
      ok: false,
      skip: buildAuditRow(entry, { reason: entry.candidateDecision })
    };
  }
  if (!isYcktAllowedSourceExtension(entry.fileExt)) {
    return {
      ok: false,
      skip: buildAuditRow(entry, { reason: "unsupported_extension" })
    };
  }

  const sourceType = isYcktArchiveExtension(entry.fileExt)
    ? "archive"
    : entry.fileExt === ".pdf"
      ? "pdf"
      : "other";
  const sourcePath = selectedSourcePathFor(entry, paths);
  const downloaded = await downloadSourceFileWithRetry({
    entry,
    sourcePath,
    sourceType,
    runtime,
    fetchFn,
    fileUrl,
    forceRefresh,
    delayMs,
    timeoutMs,
    maxAttempts,
    retryDelayMs,
    logger
  });
  if (!downloaded.ok) {
    return {
      ok: false,
      failure: buildAuditRow(entry, {
        sourceType,
        sourcePath,
        reason: downloaded.reason,
        status: downloaded.status ?? null,
        error: downloaded.error ?? null,
        responsePreview: downloaded.responsePreview ?? null
      })
    };
  }

  if (sourceType === "other") {
    return {
      ok: true,
      row: buildAuditRow(entry, {
        status: "downloaded",
        sourceType,
        sourcePath,
        selectedPdfPath: null,
        sourceSha256: downloaded.sourceSha256,
        selectedPdfSha256: null,
        bytes: downloaded.size,
        downloadMethod: downloaded.downloadMethod,
        downloadAttempts: downloaded.attempts,
        contentValidationStatus: "not_applicable"
      })
    };
  }

  if (sourceType === "pdf") {
    const selectedPdfPath = selectedPdfPathFor(entry, entry.remoteFileName || entry.fileName, paths);
    await copyFileAtomic(sourcePath, selectedPdfPath);
    return {
      ok: true,
      row: buildAuditRow(entry, {
        status: "selected",
        sourceType,
        sourcePath,
        selectedPdfPath,
        sourceSha256: downloaded.sourceSha256,
        selectedPdfSha256: await sha256File(selectedPdfPath),
        bytes: downloaded.size,
        downloadMethod: downloaded.downloadMethod,
        downloadAttempts: downloaded.attempts,
        contentValidationStatus: "valid_pdf",
        sourceValidation: downloaded.sourceValidation
      })
    };
  }

  const extractDir = join(paths.tmpDir, `${safeGroupFileName(entry.packageKey || "UNKNOWN")}__${safeGroupFileName(entry.fileId)}`);
  const extracted = await extractSelectedArchivePdf({
    archivePath: sourcePath,
    extractDir,
    execFileFn,
    archiveToolPath,
    timeoutMs: archiveExtractTimeoutMs
  });
  if (!extracted.ok) {
    await fs.rm(extractDir, { recursive: true, force: true }).catch(() => {});
    const audit = buildAuditRow(entry, {
      sourceType,
      sourcePath,
      sourceSha256: downloaded.sourceSha256,
      reason: extracted.reason,
      error: extracted.error ?? null,
      archiveEntries: extracted.entries ?? [],
      selectionCandidates: extracted.candidates ?? extracted.selectionCandidates ?? []
    });
    return isSelectionSkipReason(extracted.reason)
      ? { ok: false, skip: audit }
      : { ok: false, failure: audit };
  }

  const validation = await inspectPdfFile(extracted.extractedPath);
  if (!validation.valid) {
    await fs.rm(extractDir, { recursive: true, force: true }).catch(() => {});
    return {
      ok: false,
      failure: buildAuditRow(entry, {
        sourceType,
        sourcePath,
        sourceSha256: downloaded.sourceSha256,
        archiveEntry: extracted.archiveEntry,
        reason: validation.reason,
        sourceValidation: validation
      })
    };
  }

  const selectedPdfPath = selectedPdfPathFor(entry, extracted.archiveEntry, paths);
  await copyFileAtomic(extracted.extractedPath, selectedPdfPath);
  await fs.rm(extractDir, { recursive: true, force: true }).catch(() => {});
  return {
    ok: true,
    row: buildAuditRow(entry, {
      status: "selected",
      sourceType,
      sourcePath,
      selectedPdfPath,
      archiveEntry: extracted.archiveEntry,
      archiveEntries: extracted.entries,
      sourceSha256: downloaded.sourceSha256,
      selectedPdfSha256: await sha256File(selectedPdfPath),
      bytes: downloaded.size,
      downloadMethod: downloaded.downloadMethod,
      downloadAttempts: downloaded.attempts,
      contentValidationStatus: "valid_pdf",
      sourceValidation: validation,
      selectionCandidates: extracted.selectionCandidates
    })
  };
}

async function processYcktGroup(options) {
  const { selectionRow, context } = options;
  const failures = [];
  const skips = [];
  const candidates = selectionRow.candidates ?? [];

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const result = await processYcktCandidate(candidate, context);
    if (result.ok) {
      const lowerPrioritySkips = candidates.slice(index + 1).map((skipped) =>
        buildAuditRow(skipped, {
          reason: "skipped_lower_priority",
          selectedFileId: result.row.fileId,
          selectedFileName: result.row.fileName
        })
      );
      return {
        ok: true,
        row: {
          ...result.row,
          skippedCandidates: lowerPrioritySkips.map((row) => ({
            fileId: row.fileId,
            fileName: row.fileName,
            candidateScore: row.candidateScore,
            reason: row.reason
          }))
        },
        failures,
        skips: [...skips, ...lowerPrioritySkips]
      };
    }
    if (result.failure) {
      failures.push(result.failure);
    }
    if (result.skip) {
      skips.push(result.skip);
    }
  }

  return {
    ok: false,
    failures,
    skips: candidates.length > 0
      ? skips
      : [buildAuditRow(selectionRow, { reason: "no_download_candidate" })]
  };
}

async function appendJournalEvent(journalFile, event) {
  await fs.mkdir(dirname(journalFile), { recursive: true });
  await fs.appendFile(journalFile, `${JSON.stringify(event)}\n`, "utf-8");
}

function normalizeRemoteInfoCache(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

async function readJsonFile(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf-8"));
  } catch {
    return fallback;
  }
}

export async function downloadSelectedYcktFiles({
  selectionRows,
  runtime = null,
  fetchFn = globalThis.fetch,
  execFileFn = execFileAsync,
  fileUrl = FILE_DOWNLOAD_URLS.browserPublic,
  paths = ycktDownloadOutputPaths(),
  concurrency = SCAN_CONFIG.hsmtFileDownloadConcurrency,
  forceRefresh = SCAN_CONFIG.hsmtFileDownloadForceRefresh,
  delayMs = SCAN_CONFIG.hsmtFileDownloadDelayMs,
  timeoutMs = SCAN_CONFIG.requestTimeoutMs,
  headTimeoutMs = SCAN_CONFIG.hsmtFileHeadTimeoutMs,
  archiveToolPath = SCAN_CONFIG.hsmtFileArchiveToolPath,
  archiveExtractTimeoutMs = SCAN_CONFIG.hsmtFileArchiveExtractTimeoutMs,
  useRemoteInfoCache = SCAN_CONFIG.hsmtFileRemoteInfoCache,
  maxAttempts = SCAN_CONFIG.hsmtMaxAttempts,
  retryDelayMs = SCAN_CONFIG.retryDelayMs,
  logger = null
} = {}) {
  const remoteInfoCache = normalizeRemoteInfoCache(await readJsonFile(paths.remoteInfoCacheFile, {}));
  const selectedRows = [];
  const failures = [];
  const skips = [];
  const context = {
    paths,
    runtime,
    fetchFn,
    execFileFn,
    fileUrl,
    remoteInfoCache,
    useRemoteInfoCache,
    forceRefresh,
    delayMs: toSafeNonNegativeInt(delayMs, 0),
    timeoutMs: toSafePositiveInt(timeoutMs, 1),
    headTimeoutMs: toSafePositiveInt(headTimeoutMs, 1),
    archiveToolPath,
    archiveExtractTimeoutMs: toSafePositiveInt(archiveExtractTimeoutMs, 1),
    maxAttempts: toSafePositiveInt(maxAttempts, 1),
    retryDelayMs: toSafeNonNegativeInt(retryDelayMs, 0),
    logger
  };

  await Promise.all([
    fs.mkdir(paths.selectedSourceDir, { recursive: true }),
    fs.mkdir(paths.selectedPdfDir, { recursive: true }),
    fs.mkdir(paths.downloadDir, { recursive: true }),
    fs.mkdir(paths.cacheDir, { recursive: true }),
    fs.mkdir(paths.tmpDir, { recursive: true })
  ]);
  await fs.rm(paths.downloadJournalFile, { force: true }).catch(() => {});

  const results = await runWithConcurrency(selectionRows, toSafePositiveInt(concurrency, 1), async (selectionRow) => {
    const result = await processYcktGroup({
      selectionRow,
      context
    });
    await appendJournalEvent(paths.downloadJournalFile, {
      type: "group_result",
      recordedAt: new Date().toISOString(),
      packageKey: selectionRow.packageKey,
      result
    });
    return result;
  });

  for (const result of results) {
    if (result.ok) {
      selectedRows.push(result.row);
    }
    failures.push(...(result.failures ?? []));
    skips.push(...(result.skips ?? []));
  }

  await writeNdjson(paths.downloadManifestFile, selectedRows);
  await writeNdjson(paths.downloadFailuresFile, failures);
  await writeNdjson(paths.downloadSkipsFile, skips);
  if (useRemoteInfoCache) {
    await writeJson(paths.remoteInfoCacheFile, remoteInfoCache);
  }
  await fs.rm(paths.tmpDir, { recursive: true, force: true }).catch(() => {});

  const summary = {
    manifestFile: paths.downloadManifestFile,
    failureFile: paths.downloadFailuresFile,
    skipFile: paths.downloadSkipsFile,
    journalFile: paths.downloadJournalFile,
    remoteInfoCacheFile: useRemoteInfoCache ? paths.remoteInfoCacheFile : null,
    selectedSourceDir: paths.selectedSourceDir,
    selectedPdfDir: paths.selectedPdfDir,
    totalGroups: selectionRows.length,
    selected: selectedRows.length,
    failed: failures.length,
    skipped: skips.length
  };

  await logger?.info?.("hsmt yckt selected download finished", summary);
  return summary;
}
