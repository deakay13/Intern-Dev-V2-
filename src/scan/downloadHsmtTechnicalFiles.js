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

const REQUEST_TIMEOUT_MS = SCAN_CONFIG.requestTimeoutMs;
const RETRY_DELAY_MS = SCAN_CONFIG.retryDelayMs;
const FORCE_REFRESH = SCAN_CONFIG.hsmtFileDownloadForceRefresh;
const CONCURRENCY = SCAN_CONFIG.hsmtFileDownloadConcurrency;
const DELAY_MS = Math.max(0, SCAN_CONFIG.hsmtFileDownloadDelayMs);
const MAX_ATTEMPTS = SCAN_CONFIG.hsmtMaxAttempts;
const CHUNK_SIZE = SCAN_CONFIG.hsmtFileDownloadChunkSize;
const LIST_FILE = join(OUTPUT_PATHS.hsmtFileDir, "technical-requirement-files.ndjson");
const MANIFEST_FILE = join(OUTPUT_PATHS.hsmtFileDir, "technical-requirement-files-manifest.json");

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

export async function collectHsmtTechnicalFiles() {
  const files = [];
  const groups = {};

  for (const source of GROUP_SOURCES) {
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

function chunkFileName(chunkIndex) {
  return `chunk-${String(chunkIndex + 1).padStart(4, "0")}.json`;
}

async function writeChunkFiles(chunks) {
  await fs.rm(OUTPUT_PATHS.hsmtFileChunkDir, { recursive: true, force: true });
  await fs.mkdir(OUTPUT_PATHS.hsmtFileChunkDir, { recursive: true });
  for (const chunk of chunks) {
    await writeJson(join(OUTPUT_PATHS.hsmtFileChunkDir, chunkFileName(chunk.chunkIndex)), {
      chunkIndex: chunk.chunkIndex,
      startIndex: chunk.startIndex,
      endIndex: chunk.endIndex,
      totalFiles: chunk.files.length,
      files: chunk.files
    });
  }
}

export async function downloadHsmtTechnicalFiles({ dryRun = false, limit = 0 } = {}) {
  const logger = await createJobLogFile("hsmt-technical-file-download", FLOW_LOG_CONTEXTS.hsmtTechnicalFiles);
  const startedAt = logger.startedAt;

  try {
    const collected = await collectHsmtTechnicalFiles();
    const selectedFiles = limit > 0 ? collected.files.slice(0, limit) : collected.files;
    const chunks = splitChunks(selectedFiles, CHUNK_SIZE);
    const runtime = dryRun ? null : await readOrCreateRuntimeToken();
    await fs.mkdir(OUTPUT_PATHS.hsmtFileDir, { recursive: true });
    await writeNdjsonStream(LIST_FILE, selectedFiles);
    await writeChunkFiles(chunks);

    const summary = {
      logFile: logger.filePath,
      listFile: LIST_FILE,
      manifestFile: MANIFEST_FILE,
      dryRun,
      limit,
      downloadUrl: FILE_DOWNLOAD_URLS.browserPublic,
      downloadDir: OUTPUT_PATHS.hsmtFileDownloadDir,
      chunkDir: OUTPUT_PATHS.hsmtFileChunkDir,
      chunkSize: CHUNK_SIZE,
      groups: collected.groups,
      files: summarizeFiles(selectedFiles),
      chunks: chunks.map((chunk) => ({
        chunkIndex: chunk.chunkIndex,
        chunkFile: join(OUTPUT_PATHS.hsmtFileChunkDir, chunkFileName(chunk.chunkIndex)),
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

function terminalSummary(summary) {
  return {
    status: "success",
    manifestFile: summary.manifestFile,
    listFile: summary.listFile,
    downloadUrl: summary.downloadUrl,
    totalFiles: summary.files.totalFiles,
    downloaded: summary.downloaded,
    skipped: summary.skipped,
    failed: summary.failed,
    durationMinutes: summary.speed?.durationMinutes ?? null
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
  const limit = limitArg ? Number.parseInt(limitArg.split("=")[1] ?? "", 10) : 0;
  downloadHsmtTechnicalFiles({
    dryRun: process.argv.includes("--dry-run"),
    limit: Number.isInteger(limit) && limit > 0 ? limit : 0
  })
    .then((summary) => {
      console.log(JSON.stringify(terminalSummary(summary), null, 2));
    })
    .catch((error) => {
      console.error(`HSMT technical file download failed: ${error.message}`);
      process.exitCode = 1;
    });
}
