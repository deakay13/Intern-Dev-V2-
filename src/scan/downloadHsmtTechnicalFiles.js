import { createReadStream, createWriteStream } from "fs";
import fs from "fs/promises";
import { dirname, join } from "path";
import { once } from "events";
import { createInterface } from "readline";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { fileURLToPath } from "url";
import { FILE_DOWNLOAD_URLS, OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import { readRecordsFile, readOrCreateRuntimeToken, runWithConcurrency, safeGroupFileName, writeJson } from "./gzipSupport.js";
import {
  YCKT_SELECTION_MODES,
  buildYcktSelectionPlan,
  collectYcktCandidatesFromRecord,
  compareLegacyAndYcktSelections
} from "./hsmtYcktFileSelector.js";
import {
  downloadSelectedYcktFiles,
  ycktDownloadOutputPaths
} from "./hsmtYcktDownloader.js";

const GROUP_SOURCES = [
  {
    group: "detail",
    file: join(OUTPUT_PATHS.hsmtExtractedDir, "detail.ndjson"),
    allowedChapterCodes: new Set(["P1"])
  },
  {
    group: "ttc-ldt",
    file: join(OUTPUT_PATHS.hsmtExtractedDir, "ttc-ldt.ndjson"),
    allowedChapterCodes: new Set(["P2"])
  }
];

const REQUEST_TIMEOUT_MS = SCAN_CONFIG.hsmtFileDownloadTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.hsmtFileDownloadRetryDelayMs;
const FORCE_REFRESH = SCAN_CONFIG.hsmtFileDownloadForceRefresh;
const CONCURRENCY = SCAN_CONFIG.hsmtFileDownloadConcurrency;
const DELAY_MS = Math.max(0, SCAN_CONFIG.hsmtFileDownloadDelayMs);
const MAX_ATTEMPTS = SCAN_CONFIG.hsmtFileDownloadMaxAttempts;
const CHUNK_SIZE = SCAN_CONFIG.hsmtFileDownloadChunkSize;
const SELECTION_MODE = SCAN_CONFIG.hsmtFileSelectionMode;
const LIST_FILE = join(OUTPUT_PATHS.hsmtFileDir, "technical-requirement-files.ndjson");
const MANIFEST_FILE = join(OUTPUT_PATHS.hsmtFileDir, "technical-requirement-files-manifest.json");
const CHUNK_FILE = OUTPUT_PATHS.hsmtFileChunkOutputFile;
const YCKT_PATHS = ycktDownloadOutputPaths(OUTPUT_PATHS.hsmtFileDir);

function normalizedText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[._-]+/g, " ")
    .toLowerCase();
}

export function getTechnicalRequirementVariant(fileName) {
  const text = normalizedText(fileName);
  if (/yeu\s*cau.*ky\s*thuat/.test(text)) {
    return "yeu-cau-ky-thuat";
  }
  if (/(^|\b)yc\s*ky\s*thuat\b/.test(text)) {
    return "yc-ky-thuat";
  }
  if (/\by\s*c\s*k\s*t\b|\byckt\b/.test(text)) {
    return "yckt";
  }
  if (/thong\s*so\s*ky\s*thuat|\bts\s*ky\s*thuat\b|\btskt\b/.test(text)) {
    return "thong-so-ky-thuat";
  }
  if (/ky\s*thuat/.test(text)) {
    return "ky-thuat";
  }
  return null;
}

function hasUsableFileId(fileId) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(fileId ?? ""));
}

function extensionFromFileName(fileName) {
  const match = String(fileName ?? "").trim().match(/\.([A-Za-z0-9]+)(?:[\s)]*$|$)/);
  return match ? match[1].toLowerCase() : "no-extension";
}

export function outputPathForFile(file) {
  const baseName = `${safeGroupFileName(file.fileNameBase)}.${file.extension}`;
  const flatFileName = `${safeGroupFileName(file.notifyNo)}__${baseName}`;
  return join(
    OUTPUT_PATHS.hsmtFileDownloadDir,
    file.group,
    flatFileName
  );
}

function fileNameBase(fileName, fileId) {
  const trimmed = String(fileName ?? "").trim();
  const withoutExtension = trimmed.replace(/\.[A-Za-z0-9]+(?:[\s)]*$|$)/, "");
  return `${withoutExtension || "file"}__${fileId}`;
}

function collectFileObjects(value, path, output) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectFileObjects(item, `${path}[${index}]`, output));
    return;
  }

  if (!value || typeof value !== "object") {
    return;
  }

  // Only file metadata objects are valid download targets; text fields that merely mention
  // "ky thuat" are intentionally ignored to avoid downloading unrelated content.
  if (typeof value.fileName === "string" && hasUsableFileId(value.fileId)) {
    const variant = getTechnicalRequirementVariant(value.fileName);
    if (variant) {
      output.push({
        path,
        fileName: value.fileName.trim(),
        fileId: value.fileId,
        extension: extensionFromFileName(value.fileName),
        variant
      });
    }
  }

  for (const [key, child] of Object.entries(value)) {
    collectFileObjects(child, `${path}.${key}`, output);
  }
}

function parseFormValue(value) {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }
  return JSON.parse(value);
}

async function writeStreamChunk(stream, chunk) {
  if (!stream.write(chunk)) {
    await once(stream, "drain");
  }
}

async function writeNdjsonStream(filePath, rows) {
  await fs.mkdir(dirname(filePath), { recursive: true });
  const stream = createWriteStream(filePath, { encoding: "utf-8" });
  try {
    for (const row of rows) {
      await writeStreamChunk(stream, `${JSON.stringify(row)}\n`);
    }
  } finally {
    stream.end();
    await once(stream, "finish").catch(() => {});
  }
}

async function* readNdjsonStream(filePath) {
  const input = createReadStream(filePath, { encoding: "utf-8" });
  const lines = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      const trimmed = line.trim();
      if (trimmed) {
        yield JSON.parse(trimmed);
      }
    }
  } finally {
    lines.close();
    input.destroy();
  }
}

async function* readSourceRecords(filePath) {
  if (String(filePath).toLowerCase().endsWith(".ndjson")) {
    yield* readNdjsonStream(filePath);
    return;
  }
  for (const row of await readRecordsFile(filePath)) {
    yield row;
  }
}

export async function collectHsmtTechnicalFiles({ sources = GROUP_SOURCES } = {}) {
  const files = [];
  const groups = {};

  for (const source of sources) {
    const groupSummary = {
      sourceFile: source.file,
      sourceRows: 0,
      parsedFormValue: 0,
      parseFailed: 0,
      skippedByChapter: 0,
      files: 0
    };

    for await (const row of readSourceRecords(source.file)) {
      groupSummary.sourceRows += 1;
      for (const dto of row.hsmt?.bidoInvBiddingDTO ?? []) {
        if (!source.allowedChapterCodes.has(String(dto?.chapterCode ?? ""))) {
          groupSummary.skippedByChapter += 1;
          continue;
        }

        let formValue;
        try {
          formValue = parseFormValue(dto.formValue);
          groupSummary.parsedFormValue += 1;
        } catch {
          groupSummary.parseFailed += 1;
          continue;
        }

        const collected = [];
        collectFileObjects(formValue, "formValue", collected);
        for (const file of collected) {
          files.push({
            group: source.group,
            notifyNo: row.notifyNo,
            dtoId: dto.id ?? null,
            chapterCode: dto.chapterCode ?? null,
            formCode: dto.formCode ?? null,
            ...file
          });
          groupSummary.files += 1;
        }
      }
    }

    groups[source.group] = groupSummary;
  }

  const unique = [...new Map(files.map((file) => [
    `${file.group}|${file.notifyNo}|${file.dtoId}|${file.path}|${file.fileId}`,
    file
  ])).values()];

  return {
    files: unique.map((file) => {
      const fileNameBaseValue = fileNameBase(file.fileName, file.fileId);
      return {
        ...file,
        fileNameBase: fileNameBaseValue,
        outputFile: outputPathForFile({ ...file, fileNameBase: fileNameBaseValue })
      };
    }),
    groups
  };
}

function mergeYcktGroupStats(target, stats) {
  target.sourceRows += stats.sourceRows ?? 0;
  target.parsedFormValue += stats.parsedFormValue ?? 0;
  target.parseFailed += stats.parseFailed ?? 0;
  target.skippedByChapter += stats.skippedByChapter ?? 0;
  target.files += stats.files ?? 0;
}

export async function collectHsmtYcktCandidates({ sources = GROUP_SOURCES } = {}) {
  const candidates = [];
  const groups = {};

  for (const source of sources) {
    const groupSummary = {
      sourceFile: source.file,
      sourceRows: 0,
      parsedFormValue: 0,
      parseFailed: 0,
      skippedByChapter: 0,
      files: 0
    };
    let rowIndex = 0;

    for await (const row of readSourceRecords(source.file)) {
      const collected = collectYcktCandidatesFromRecord(row, {
        sourceGroup: source.group,
        allowedChapterCodes: source.allowedChapterCodes,
        rowIndex
      });
      mergeYcktGroupStats(groupSummary, collected.stats);
      candidates.push(...collected.candidates);
      rowIndex += 1;
    }

    groups[source.group] = groupSummary;
  }

  const unique = [...new Map(candidates.map((candidate) => [
    `${candidate.packageKey}|${candidate.sourceGroup}|${candidate.dtoId}|${candidate.fileId}`,
    candidate
  ])).values()];

  return { candidates: unique, groups };
}

function downloadUrl(fileId) {
  const url = new URL(FILE_DOWNLOAD_URLS.browserPublic);
  url.searchParams.set("fileId", fileId);
  return url.toString();
}

async function sleep(ms) {
  if (ms <= 0) {
    return;
  }
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function fileDownloadHeaders(runtime) {
  const headers = { ...(runtime?.headers ?? {}) };
  // GET downloads must reuse the captured browser session, but content-length from POST
  // requests would make this request invalid.
  delete headers["content-length"];
  headers.accept = "application/octet-stream,*/*";
  return headers;
}

async function streamResponseToFile(response, filePath) {
  await fs.mkdir(dirname(filePath), { recursive: true });
  const tempFile = `${filePath}.tmp`;
  let bytes = 0;
  const counter = async function* (source) {
    for await (const chunk of source) {
      bytes += chunk.length;
      yield chunk;
    }
  };

  try {
    await pipeline(
      counter(Readable.fromWeb(response.body)),
      createWriteStream(tempFile)
    );
    await fs.rename(tempFile, filePath);
    return bytes;
  } catch (error) {
    await fs.rm(tempFile, { force: true });
    throw error;
  }
}

async function downloadFileOnce(file, runtime) {
  if (!FORCE_REFRESH) {
    try {
      const stat = await fs.stat(file.outputFile);
      if (stat.size > 0) {
        return { ...file, skipped: true, bytes: stat.size };
      }
    } catch {
      // Missing file; download it.
    }
  }

  await sleep(DELAY_MS);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(downloadUrl(file.fileId), {
      method: "GET",
      headers: fileDownloadHeaders(runtime),
      signal: controller.signal
    });
    if (!response.ok) {
      const preview = await response.text().catch(() => "");
      const error = new Error(`download failed with status ${response.status}`);
      error.statusCode = response.status;
      error.responsePreview = preview.slice(0, 200);
      throw error;
    }

    const bytes = await streamResponseToFile(response, file.outputFile);
    return {
      ...file,
      skipped: false,
      bytes,
      contentType: response.headers.get("content-type"),
      contentDisposition: response.headers.get("content-disposition")
    };
  } finally {
    clearTimeout(timeout);
  }
}

function isRetryableDownloadError(error) {
  return error.name === "AbortError" ||
    ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(error.code) ||
    error.statusCode === 0 ||
    error.statusCode === 408 ||
    error.statusCode === 425 ||
    error.statusCode === 429 ||
    error.statusCode >= 500;
}

async function downloadFile(file, runtime, logger) {
  let attempt = 1;
  while (true) {
    try {
      return await downloadFileOnce(file, runtime);
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS || !isRetryableDownloadError(error)) {
        throw error;
      }

      await logger?.warn("hsmt technical file retry", {
        fileId: file.fileId,
        fileName: file.fileName,
        notifyNo: file.notifyNo,
        attempt,
        retryInMs: RETRY_DELAY_MS,
        error: errorSummary(error)
      });
      attempt += 1;
      await sleep(RETRY_DELAY_MS);
    }
  }
}

function summarizeFiles(files) {
  const byGroup = {};
  const byExt = {};
  for (const file of files) {
    byGroup[file.group] ??= { files: 0, notifyNos: new Set(), extensions: {} };
    byGroup[file.group].files += 1;
    byGroup[file.group].notifyNos.add(file.notifyNo);
    byGroup[file.group].extensions[file.extension] = (byGroup[file.group].extensions[file.extension] ?? 0) + 1;
    byExt[file.extension] = (byExt[file.extension] ?? 0) + 1;
  }

  return {
    totalFiles: files.length,
    byExt,
    byGroup: Object.fromEntries(Object.entries(byGroup).map(([group, summary]) => [group, {
      files: summary.files,
      notifyNoCount: summary.notifyNos.size,
      extensions: summary.extensions
    }]))
  };
}

function splitChunks(files, chunkSize) {
  // Chunking here means batching the file list for logging/resume visibility; each binary
  // file is still downloaded with one request by fileId.
  const chunks = [];
  for (let index = 0; index < files.length; index += chunkSize) {
    chunks.push({
      chunkIndex: chunks.length,
      startIndex: index,
      endIndex: Math.min(index + chunkSize, files.length) - 1,
      files: files.slice(index, index + chunkSize)
    });
  }
  return chunks;
}

export async function writeChunkNdjsonFile(chunks, outputFile = CHUNK_FILE, chunkDir = dirname(outputFile)) {
  await fs.rm(chunkDir, { recursive: true, force: true });
  await fs.mkdir(chunkDir, { recursive: true });
  await writeNdjsonStream(outputFile, chunks.map((chunk) => ({
    chunkIndex: chunk.chunkIndex,
    startIndex: chunk.startIndex,
    endIndex: chunk.endIndex,
    totalFiles: chunk.files.length,
    files: chunk.files
  })));
}

export async function downloadLegacyHsmtTechnicalFiles({ dryRun = false, limit = 0, collected = null } = {}) {
  const logger = await createJobLogFile("hsmt-technical-file-download", FLOW_LOG_CONTEXTS.hsmtTechnicalFiles);
  const startedAt = logger.startedAt;

  try {
    const collectedFiles = collected ?? await collectHsmtTechnicalFiles();
    const selectedFiles = limit > 0 ? collectedFiles.files.slice(0, limit) : collectedFiles.files;
    const chunks = splitChunks(selectedFiles, CHUNK_SIZE);
    const runtime = dryRun ? null : await readOrCreateRuntimeToken();
    await fs.mkdir(OUTPUT_PATHS.hsmtFileDir, { recursive: true });
    await writeNdjsonStream(LIST_FILE, selectedFiles);
    await writeChunkNdjsonFile(chunks);

    const summary = {
      logFile: logger.filePath,
      listFile: LIST_FILE,
      manifestFile: MANIFEST_FILE,
      chunkFile: CHUNK_FILE,
      dryRun,
      limit,
      downloadUrl: FILE_DOWNLOAD_URLS.browserPublic,
      downloadDir: OUTPUT_PATHS.hsmtFileDownloadDir,
      chunkDir: OUTPUT_PATHS.hsmtFileChunkDir,
      chunkSize: CHUNK_SIZE,
      groups: collectedFiles.groups,
      files: summarizeFiles(selectedFiles),
      chunks: chunks.map((chunk) => ({
        chunkIndex: chunk.chunkIndex,
        chunkFile: CHUNK_FILE,
        startIndex: chunk.startIndex,
        endIndex: chunk.endIndex,
        totalFiles: chunk.files.length,
        downloaded: 0,
        skipped: 0,
        failed: 0
      })),
      downloaded: 0,
      skipped: 0,
      failed: 0,
      failedFiles: []
    };

    if (!dryRun) {
      for (const chunk of chunks) {
        await logger.info("hsmt technical file chunk started", {
          chunkIndex: chunk.chunkIndex,
          totalFiles: chunk.files.length
        });

        const chunkResults = await runWithConcurrency(chunk.files, CONCURRENCY, async (file) => {
          try {
            return await downloadFile(file, runtime, logger);
          } catch (error) {
            await logger.warn("hsmt technical file failed", {
              fileId: file.fileId,
              fileName: file.fileName,
              notifyNo: file.notifyNo,
              error: errorSummary(error)
            });
            return { ...file, failed: true, error: errorSummary(error) };
          }
        });

        const chunkSummary = summary.chunks[chunk.chunkIndex];
        chunkSummary.downloaded = chunkResults.filter((result) => !result.failed && !result.skipped).length;
        chunkSummary.skipped = chunkResults.filter((result) => !result.failed && result.skipped).length;
        chunkSummary.failed = chunkResults.filter((result) => result.failed).length;
        summary.downloaded += chunkSummary.downloaded;
        summary.skipped += chunkSummary.skipped;
        summary.failed += chunkSummary.failed;
        if (summary.failedFiles.length < 50) {
          summary.failedFiles.push(...chunkResults
            .filter((result) => result.failed)
            .slice(0, 50 - summary.failedFiles.length));
        }
        await logger.info("hsmt technical file chunk finished", chunkSummary);
      }
    }

    summary.speed = durationSummary(startedAt);
    await writeJson(MANIFEST_FILE, summary);
    await logger.info("hsmt technical file job finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    const speed = durationSummary(startedAt);
    await logger.error("hsmt technical file job failed", { ...speed, error: errorSummary(error) });
    await writeJobResult(logger, "failed", { ...speed, error: errorSummary(error) });
    throw error;
  }
}

function summarizeYcktSelection(plan) {
  const rowsWithCandidate = plan.selectionRows.filter((row) => row.selectedFileId);
  return {
    totalCandidates: plan.candidateRows.length,
    totalPackages: plan.totalPackages,
    limitedPackages: plan.limitedPackages,
    packagesWithDownloadCandidate: rowsWithCandidate.length,
    packagesWithoutDownloadCandidate: plan.selectionRows.length - rowsWithCandidate.length
  };
}

async function writeYcktSelectionArtifacts({
  plan,
  compareRows = null,
  paths = YCKT_PATHS
}) {
  await writeNdjsonStream(paths.candidateFile, plan.candidateRows);
  await writeNdjsonStream(paths.selectionManifestFile, plan.selectionRows);
  if (compareRows) {
    await writeNdjsonStream(paths.selectionCompareFile, compareRows);
  }
}

async function buildYcktSelectionArtifacts({ limit = 0, legacyFiles = null } = {}) {
  const collected = await collectHsmtYcktCandidates();
  const plan = buildYcktSelectionPlan(collected.candidates, { limit });
  const compareRows = legacyFiles ? compareLegacyAndYcktSelections(legacyFiles, plan.selectionRows) : null;
  await writeYcktSelectionArtifacts({ plan, compareRows });
  return {
    collected,
    plan,
    compareRows,
    summary: summarizeYcktSelection(plan)
  };
}

async function downloadPrimaryYcktTechnicalFiles({ dryRun = false, limit = 0 } = {}) {
  const logger = await createJobLogFile("hsmt-yckt-file-download", FLOW_LOG_CONTEXTS.hsmtTechnicalFiles);
  const startedAt = logger.startedAt;

  try {
    await fs.mkdir(OUTPUT_PATHS.hsmtFileDir, { recursive: true });
    const selection = await buildYcktSelectionArtifacts({ limit });
    const summary = {
      mode: YCKT_SELECTION_MODES.primaryYckt,
      logFile: logger.filePath,
      dryRun,
      limit,
      downloadUrl: FILE_DOWNLOAD_URLS.browserPublic,
      selection: {
        candidateFile: YCKT_PATHS.candidateFile,
        manifestFile: YCKT_PATHS.selectionManifestFile,
        ...selection.summary,
        groups: selection.collected.groups
      },
      download: null
    };

    if (!dryRun) {
      const runtime = await readOrCreateRuntimeToken();
      summary.download = await downloadSelectedYcktFiles({
        selectionRows: selection.plan.selectionRows,
        runtime,
        logger
      });
    }

    summary.speed = durationSummary(startedAt);
    await writeJson(MANIFEST_FILE, summary);
    await logger.info("hsmt yckt file job finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    const speed = durationSummary(startedAt);
    await logger.error("hsmt yckt file job failed", { ...speed, error: errorSummary(error) });
    await writeJobResult(logger, "failed", { ...speed, error: errorSummary(error) });
    throw error;
  }
}

async function compareYcktTechnicalFiles({ dryRun = false, limit = 0 } = {}) {
  const legacyFiles = await collectHsmtTechnicalFiles();
  const legacySummary = await downloadLegacyHsmtTechnicalFiles({ dryRun, limit, collected: legacyFiles });
  const selectedLegacyFiles = limit > 0 ? legacyFiles.files.slice(0, limit) : legacyFiles.files;
  const selection = await buildYcktSelectionArtifacts({ limit, legacyFiles: selectedLegacyFiles });

  return {
    ...legacySummary,
    mode: YCKT_SELECTION_MODES.compare,
    ycktSelection: {
      candidateFile: YCKT_PATHS.candidateFile,
      manifestFile: YCKT_PATHS.selectionManifestFile,
      compareFile: YCKT_PATHS.selectionCompareFile,
      ...selection.summary
    }
  };
}

export async function downloadHsmtTechnicalFiles({
  dryRun = false,
  limit = 0,
  selectionMode = SELECTION_MODE,
  modeHandlers = null
} = {}) {
  const handlers = modeHandlers ?? {
    [YCKT_SELECTION_MODES.legacy]: downloadLegacyHsmtTechnicalFiles,
    [YCKT_SELECTION_MODES.compare]: compareYcktTechnicalFiles,
    [YCKT_SELECTION_MODES.primaryYckt]: downloadPrimaryYcktTechnicalFiles
  };
  const mode = String(selectionMode || YCKT_SELECTION_MODES.legacy).trim().toLowerCase();
  if (mode === YCKT_SELECTION_MODES.legacy) {
    return handlers[YCKT_SELECTION_MODES.legacy]({ dryRun, limit });
  }
  if (mode === YCKT_SELECTION_MODES.compare) {
    return handlers[YCKT_SELECTION_MODES.compare]({ dryRun, limit });
  }
  if (mode === YCKT_SELECTION_MODES.primaryYckt) {
    return handlers[YCKT_SELECTION_MODES.primaryYckt]({ dryRun, limit });
  }
  throw new Error(`Unsupported HSMT file selection mode: ${selectionMode}`);
}

function terminalSummary(summary) {
  return {
    status: "success",
    mode: summary.mode ?? YCKT_SELECTION_MODES.legacy,
    manifestFile: summary.manifestFile,
    listFile: summary.listFile,
    downloadUrl: summary.downloadUrl,
    totalFiles: summary.files?.totalFiles ?? summary.selection?.totalCandidates ?? null,
    downloaded: summary.downloaded ?? summary.download?.selected ?? null,
    skipped: summary.skipped ?? summary.download?.skipped ?? null,
    failed: summary.failed ?? summary.download?.failed ?? null,
    ycktSelection: summary.ycktSelection ?? summary.selection ?? null,
    durationMinutes: summary.speed?.durationMinutes ?? null
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
  const limit = limitArg ? Number.parseInt(limitArg.split("=")[1] ?? "", 10) : 0;
  const modeArg = process.argv.find((arg) => arg.startsWith("--mode="));
  downloadHsmtTechnicalFiles({
    dryRun: process.argv.includes("--dry-run"),
    limit: Number.isInteger(limit) && limit > 0 ? limit : 0,
    selectionMode: modeArg ? modeArg.split("=")[1] : undefined
  })
    .then((summary) => {
      console.log(JSON.stringify(terminalSummary(summary), null, 2));
    })
    .catch((error) => {
      console.error(`HSMT technical file download failed: ${error.message}`);
      process.exitCode = 1;
    });
}
