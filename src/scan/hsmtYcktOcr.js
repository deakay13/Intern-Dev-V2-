import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { promisify } from "node:util";
import { OUTPUT_PATHS, PROJECT_ROOT, SCAN_CONFIG } from "../config/appConfig.js";
import { readRecordsFile, safeGroupFileName, writeJson, writeNdjson } from "./gzipSupport.js";

const execFileAsync = promisify(execFile);
const PDF_INSPECT_HELPER = join(PROJECT_ROOT, "src", "tools", "inspect_pdf_text.py");
const OCR_PROFILE = "tesseract-fast";
const OCR_TASK_TYPE = "hsmt-yckt-ocr";
const TERMINAL_CLASSIFICATIONS = new Set(["invalid_pdf", "no_ocrable_content", "dependency_error"]);

function toPositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function nowIso(nowFn) {
  return nowFn().toISOString();
}

function pathExists(filePath) {
  return fs.access(filePath).then(() => true).catch(() => false);
}

async function fileExistsWithContent(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

async function readRowsOrEmpty(filePath) {
  try {
    return await readRecordsFile(filePath);
  } catch {
    return [];
  }
}

async function appendJournalEvent(filePath, event) {
  await fs.mkdir(dirname(filePath), { recursive: true });
  await fs.appendFile(filePath, `${JSON.stringify(event)}\n`, "utf-8");
}

async function sha256File(filePath) {
  const hash = createHash("sha256");
  const handle = await fs.open(filePath, "r");
  try {
    const stream = handle.createReadStream();
    for await (const chunk of stream) {
      hash.update(chunk);
    }
    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

async function readPdfMagic(filePath) {
  const handle = await fs.open(filePath, "r");
  try {
    const buffer = Buffer.alloc(5);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead).toString("latin1");
  } finally {
    await handle.close();
  }
}

async function isPdfFile(filePath) {
  return (await readPdfMagic(filePath)).startsWith("%PDF-");
}

async function copyFileAtomic(sourcePath, outputPath) {
  await fs.mkdir(dirname(outputPath), { recursive: true });
  const tempPath = `${outputPath}.tmp-${process.pid}-${Date.now()}`;
  await fs.copyFile(sourcePath, tempPath);
  await fs.rm(outputPath, { force: true });
  await fs.rename(tempPath, outputPath);
}

function safeBaseName(value, fallback = "file") {
  return safeGroupFileName(String(value || fallback).replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_"));
}

export function hsmtYcktOcrOutputPaths({
  ocrDir = OUTPUT_PATHS.hsmtYcktOcrDir,
  ocrPdfDir = OUTPUT_PATHS.hsmtYcktOcrPdfDir
} = {}) {
  return {
    ocrDir,
    ocrPdfDir,
    resultsFile: join(ocrDir, "hsmt-yckt-ocr-results.ndjson"),
    failuresFile: join(ocrDir, "hsmt-yckt-ocr-failures.ndjson"),
    skipsFile: join(ocrDir, "hsmt-yckt-ocr-skips.ndjson"),
    journalFile: join(ocrDir, "hsmt-yckt-ocr-journal.ndjson"),
    summaryFile: join(ocrDir, "hsmt-yckt-ocr-summary.json")
  };
}

export function buildOcrMyPdfArgs(inputPdfPath, outputPdfPath, {
  languages = SCAN_CONFIG.hsmtYcktOcrLanguages,
  jobs = SCAN_CONFIG.hsmtYcktOcrJobs
} = {}) {
  return [
    "--mode",
    "skip",
    "--output-type",
    "pdf",
    "-O",
    "0",
    "-l",
    String(languages || "vie"),
    "-j",
    String(toPositiveInteger(jobs, 1)),
    "--fast-web-view",
    "0",
    "--skip-big",
    "3",
    "--tesseract-timeout",
    "15",
    inputPdfPath,
    outputPdfPath
  ];
}

export function buildOcrEnvironment({
  baseEnv = process.env,
  extraPaths = SCAN_CONFIG.hsmtYcktOcrExtraPaths,
  tessdataPrefix = SCAN_CONFIG.hsmtYcktTessdataPrefix
} = {}) {
  const env = { ...baseEnv };
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "PATH";
  if (extraPaths) {
    env[pathKey] = `${extraPaths};${env[pathKey] ?? ""}`;
  }
  if (tessdataPrefix) {
    env.TESSDATA_PREFIX = tessdataPrefix;
  }
  return env;
}

function outputPdfPathFor(row, paths) {
  const ext = extname(row.selectedPdfPath || row.fileName || ".pdf") || ".pdf";
  const sourceName = basename(row.selectedPdfPath || row.fileName || row.fileId || "selected.pdf");
  const base = safeBaseName(sourceName.replace(new RegExp(`${ext}$`, "i"), ""), row.fileId || "selected");
  return join(
    paths.ocrPdfDir,
    `${safeBaseName(row.packageKey || row.notifyNo || "UNKNOWN")}__${safeBaseName(row.fileId || "NO_FILE_ID")}__${base}.ocr.pdf`
  );
}

function parseInspectorOutput(stdout) {
  try {
    return JSON.parse(String(stdout ?? "{}"));
  } catch {
    return {
      classification: "invalid_pdf",
      method: "pdfplumber",
      pageCount: null,
      inspectedPageCount: 0,
      totalTextCharCount: 0,
      totalWordCount: 0,
      needsOcrPageCount: 0,
      pages: [],
      error: "Inspector returned invalid JSON."
    };
  }
}

export async function inspectPdfTextLayer({
  pdfPath,
  execFileFn = execFileAsync,
  inspectFn = null,
  pythonPath = SCAN_CONFIG.hsmtYcktPythonPath,
  ocrEnv = buildOcrEnvironment(),
  maxPages = null,
  timeoutMs = 600000
} = {}) {
  if (inspectFn) {
    return inspectFn({ pdfPath, maxPages });
  }

  const args = [PDF_INSPECT_HELPER, "--input", pdfPath];
  const limitedPages = toPositiveInteger(maxPages, 0);
  if (limitedPages > 0) {
    args.push("--max-pages", String(limitedPages));
  }
  const result = await execFileFn(pythonPath, args, {
    timeout: timeoutMs,
    env: ocrEnv
  });
  return parseInspectorOutput(result?.stdout);
}

function canUseNativeFastPath(inspection, minChars) {
  const pages = Array.isArray(inspection?.pages) ? inspection.pages : [];
  return (inspection?.totalTextCharCount ?? 0) >= minChars
    && pages.length > 0
    && pages.every((page) => !page.needsOcr);
}

function nativeFastPathInspection(inspection) {
  return {
    ...inspection,
    classification: "text_complete",
    nativeFastPath: true,
    nativeCheckedPages: inspection.inspectedPageCount ?? inspection.pageCount ?? null,
    nativeTextCharCount: inspection.totalTextCharCount ?? null
  };
}

function textLayerMetadata(inspection = {}) {
  const inspected = inspection ?? {};
  return {
    pdfTextClassification: inspected.classification ?? null,
    pageCount: inspected.pageCount ?? null,
    inspectedPageCount: inspected.inspectedPageCount ?? null,
    textCharCount: inspected.totalTextCharCount ?? null,
    textWordCount: inspected.totalWordCount ?? null,
    needsOcrPageCount: inspected.needsOcrPageCount ?? null,
    textExtractMethod: inspected.method ?? null,
    nativeFastPath: inspected.nativeFastPath ?? false,
    nativeCheckedPages: inspected.nativeCheckedPages ?? null,
    nativeTextCharCount: inspected.nativeTextCharCount ?? null
  };
}

function taskFingerprint(row) {
  return row.selectedPdfSha256 || row.sourceSha256 || row.selectedPdfPath || row.fileId || null;
}

function sameSource(left, right) {
  return left?.fileId
    && right?.fileId === left.fileId
    && taskFingerprint(left)
    && taskFingerprint(left) === taskFingerprint(right);
}

function upsertByFileId(rows, row) {
  const key = row.fileId || row.taskId;
  const output = [];
  let replaced = false;
  for (const existing of rows) {
    if ((existing.fileId || existing.taskId) === key) {
      output.push(row);
      replaced = true;
    } else {
      output.push(existing);
    }
  }
  if (!replaced) {
    output.push(row);
  }
  return output;
}

function removeByFileId(rows, row) {
  const key = row.fileId || row.taskId;
  return rows.filter((existing) => (existing.fileId || existing.taskId) !== key);
}

function failureReason(error, inspection = null) {
  if (inspection?.classification === "invalid_pdf") {
    return "invalid_pdf";
  }
  if (inspection?.classification === "no_ocrable_content") {
    return "no_ocrable_content";
  }
  if (inspection?.classification === "dependency_error") {
    return "missing_pdf_inspector_dependency";
  }
  if (error?.code === "ENOENT") {
    return String(error.message ?? "").includes("ocrmypdf")
      ? "missing_ocrmypdf"
      : "missing_ocr_dependency";
  }
  if (error?.timedOut || error?.code === "ETIMEDOUT") {
    return "ocr_timeout";
  }
  if (/tesseract|ghostscript|gswin|traineddata|failed loading language/i.test(`${error?.message ?? ""}\n${error?.stderr ?? ""}`)) {
    return "missing_ocr_dependency";
  }
  return "ocr_or_inspect_failed";
}

function failureRow(row, reason, error, {
  inspection = null,
  nowFn = () => new Date()
} = {}) {
  return {
    ...row,
    ocrStatus: reason,
    ocrPdfPath: null,
    ocrPdfSha256: null,
    ocrProfile: null,
    ...textLayerMetadata(inspection),
    error: error?.message ?? inspection?.error ?? reason,
    terminal: TERMINAL_CLASSIFICATIONS.has(inspection?.classification),
    processedAt: nowIso(nowFn)
  };
}

async function applySelectedPdfRetention(row, ocrStatus, selectedPdfRetention) {
  const shouldDelete = selectedPdfRetention === "delete_success"
    || (selectedPdfRetention === "ocr_completed_only" && ocrStatus === "ocr_completed");
  if (!shouldDelete || !row.selectedPdfPath) {
    return {
      selectedPdfPath: row.selectedPdfPath,
      selectedPdfRetention,
      selectedPdfDeletedAt: null,
      selectedPdfDeleteError: null
    };
  }

  try {
    await fs.rm(row.selectedPdfPath, { force: true });
    return {
      selectedPdfPath: null,
      selectedPdfRetention,
      selectedPdfDeletedAt: new Date().toISOString(),
      selectedPdfDeleteError: null
    };
  } catch (error) {
    return {
      selectedPdfPath: row.selectedPdfPath,
      selectedPdfRetention,
      selectedPdfDeletedAt: null,
      selectedPdfDeleteError: error.message
    };
  }
}

async function successRow(row, {
  ocrPdfPath,
  ocrStatus,
  ocrProfile,
  inspection,
  selectedPdfRetention,
  nowFn
}) {
  const retention = await applySelectedPdfRetention(row, ocrStatus, selectedPdfRetention);
  return {
    ...row,
    selectedPdfPath: retention.selectedPdfPath,
    selectedPdfRetention: retention.selectedPdfRetention,
    selectedPdfDeletedAt: retention.selectedPdfDeletedAt,
    selectedPdfDeleteError: retention.selectedPdfDeleteError,
    ocrStatus,
    ocrPdfPath,
    ocrPdfSha256: await sha256File(ocrPdfPath),
    ocrProfile,
    ocrAttemptProfiles: ocrProfile === "pass-through" ? [] : [ocrProfile],
    ...textLayerMetadata(inspection),
    error: null,
    processedAt: nowIso(nowFn)
  };
}

async function writeOcrState(paths, {
  results,
  failures,
  skips,
  summary
}) {
  await fs.mkdir(paths.ocrDir, { recursive: true });
  await fs.mkdir(paths.ocrPdfDir, { recursive: true });
  await writeNdjson(paths.resultsFile, results);
  await writeNdjson(paths.failuresFile, failures);
  await writeNdjson(paths.skipsFile, skips);
  await writeJson(paths.summaryFile, summary);
}

async function loadOcrState(paths) {
  return {
    results: await readRowsOrEmpty(paths.resultsFile),
    failures: await readRowsOrEmpty(paths.failuresFile),
    skips: await readRowsOrEmpty(paths.skipsFile)
  };
}

function summarizeState({ results, failures, skips, startedAt, finishedAt }) {
  return {
    startedAt: startedAt?.toISOString?.() ?? null,
    finishedAt: finishedAt?.toISOString?.() ?? null,
    results: results.length,
    failures: failures.length,
    skips: skips.length,
    completed: results.filter((row) => row.ocrStatus === "ocr_completed").length,
    passThrough: results.filter((row) => row.ocrStatus === "ocr_skipped_existing_text").length,
    reused: results.filter((row) => row.ocrStatus === "ocr_reused_existing").length
  };
}

function existingReusableRow(task, results) {
  return results.find((row) =>
    sameSource(task, row)
    && row.ocrPdfPath
  );
}

async function recordTaskFailure({
  task,
  reason,
  error,
  inspection = null,
  paths,
  nowFn = () => new Date()
}) {
  const startedAt = nowFn();
  const state = await loadOcrState(paths);
  const row = failureRow(task, reason, error, { inspection, nowFn });
  const failures = upsertByFileId(state.failures, row);
  const summary = summarizeState({
    results: state.results,
    failures,
    skips: state.skips,
    startedAt,
    finishedAt: nowFn()
  });
  await writeOcrState(paths, { ...state, failures, summary });
  await appendJournalEvent(paths.journalFile, {
    type: "failure",
    reason,
    fileId: task.fileId ?? null,
    packageKey: task.packageKey ?? null,
    processedAt: row.processedAt
  });
  return { ok: false, status: "failed", row };
}

export async function recordHsmtYcktOcrFailure(task, error, options = {}) {
  const paths = hsmtYcktOcrOutputPaths(options.paths);
  return recordTaskFailure({
    task,
    reason: failureReason(error),
    error,
    paths,
    nowFn: options.nowFn ?? (() => new Date())
  });
}

async function inspectForAction({ task, inspectFn, execFileFn, ocrEnv, nowFn }) {
  const nativeFastPath = SCAN_CONFIG.hsmtYcktNativeFastPath;
  if (nativeFastPath) {
    const sampleInspection = await inspectPdfTextLayer({
      pdfPath: task.selectedPdfPath,
      inspectFn,
      execFileFn,
      ocrEnv,
      pythonPath: SCAN_CONFIG.hsmtYcktPythonPath,
      maxPages: SCAN_CONFIG.hsmtYcktNativePdfCheckPages,
      timeoutMs: SCAN_CONFIG.hsmtYcktOcrTimeoutMs
    });
    if (canUseNativeFastPath(sampleInspection, SCAN_CONFIG.hsmtYcktNativePdfMinChars)) {
      return { ok: true, action: "pass_through", inspection: nativeFastPathInspection(sampleInspection) };
    }
  }

  const inspection = await inspectPdfTextLayer({
    pdfPath: task.selectedPdfPath,
    inspectFn,
    execFileFn,
    ocrEnv,
    pythonPath: SCAN_CONFIG.hsmtYcktPythonPath,
    timeoutMs: SCAN_CONFIG.hsmtYcktOcrTimeoutMs
  });
  if (inspection.classification === "text_complete") {
    return { ok: true, action: "pass_through", inspection };
  }
  if (TERMINAL_CLASSIFICATIONS.has(inspection.classification)) {
    return {
      ok: false,
      result: failureRow(task, failureReason(null, inspection), null, { inspection, nowFn })
    };
  }
  if (["text_mixed", "scan_only"].includes(inspection.classification)) {
    return { ok: true, action: "ocr", inspection };
  }
  return {
    ok: false,
    result: failureRow(
      task,
      "unsupported_pdf_text_classification",
      new Error(`Unsupported PDF classification: ${inspection.classification}`),
      { inspection, nowFn }
    )
  };
}

async function runOcrMyPdf({
  task,
  outputPdfPath,
  initialInspection,
  execFileFn,
  runOcrFn,
  inspectFn,
  ocrEnv
}) {
  const tempOutputPath = `${outputPdfPath}.tmp.pdf`;
  await fs.mkdir(dirname(outputPdfPath), { recursive: true });
  await fs.rm(tempOutputPath, { force: true });
  const args = buildOcrMyPdfArgs(task.selectedPdfPath, tempOutputPath);

  try {
    if (runOcrFn) {
      await runOcrFn({
        command: "ocrmypdf",
        args,
        inputPdfPath: task.selectedPdfPath,
        outputPdfPath: tempOutputPath,
        timeoutMs: SCAN_CONFIG.hsmtYcktOcrTimeoutMs,
        ocrEnv
      });
    } else {
      await spawnOcrMyPdf("ocrmypdf", args, {
        timeoutMs: SCAN_CONFIG.hsmtYcktOcrTimeoutMs,
        env: ocrEnv
      });
    }

    if (!await fileExistsWithContent(tempOutputPath)) {
      throw new Error("OCRmyPDF did not create an output PDF.");
    }
    const finalInspection = await inspectPdfTextLayer({
      pdfPath: tempOutputPath,
      inspectFn,
      execFileFn,
      pythonPath: SCAN_CONFIG.hsmtYcktPythonPath,
      ocrEnv,
      timeoutMs: SCAN_CONFIG.hsmtYcktOcrTimeoutMs
    });
    if (finalInspection.classification !== "text_complete") {
      throw new Error(`OCR output text layer is incomplete: ${finalInspection.classification}`);
    }
    if (initialInspection.pageCount && finalInspection.pageCount && initialInspection.pageCount !== finalInspection.pageCount) {
      throw new Error(`OCR output page count changed: ${initialInspection.pageCount} -> ${finalInspection.pageCount}`);
    }
    await fs.rm(outputPdfPath, { force: true });
    await fs.rename(tempOutputPath, outputPdfPath);
    return finalInspection;
  } finally {
    await fs.rm(tempOutputPath, { force: true });
  }
}

function spawnOcrMyPdf(command, args, {
  timeoutMs,
  env
} = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env,
      stdio: ["ignore", "ignore", "pipe"]
    });
    const stderrChunks = [];
    const timer = timeoutMs > 0
      ? setTimeout(() => {
        child.kill();
        const error = new Error(`OCRmyPDF timed out after ${timeoutMs}ms.`);
        error.code = "ETIMEDOUT";
        error.timedOut = true;
        reject(error);
      }, timeoutMs)
      : null;

    child.stderr.on("data", (chunk) => stderrChunks.push(Buffer.from(chunk)));
    child.on("error", (error) => {
      if (timer) {
        clearTimeout(timer);
      }
      reject(error);
    });
    child.on("close", (code) => {
      if (timer) {
        clearTimeout(timer);
      }
      if (code === 0) {
        resolve({ code });
        return;
      }
      const error = new Error(`${command} exited with code ${code}`);
      error.code = code;
      error.stderr = Buffer.concat(stderrChunks).toString("utf-8").trim();
      reject(error);
    });
  });
}

export async function processHsmtYcktOcrTask({
  task,
  execFileFn = execFileAsync,
  inspectFn = null,
  runOcrFn = null,
  paths: customPaths,
  nowFn = () => new Date()
} = {}) {
  if (!task || task.type !== OCR_TASK_TYPE) {
    throw new Error(`Unsupported HSMT YCKT OCR task type: ${task?.type ?? "missing"}`);
  }

  const paths = hsmtYcktOcrOutputPaths(customPaths);
  await fs.mkdir(paths.ocrDir, { recursive: true });
  await fs.mkdir(paths.ocrPdfDir, { recursive: true });
  const startedAt = nowFn();
  const state = await loadOcrState(paths);
  const existing = existingReusableRow(task, state.results);
  if (existing && await fileExistsWithContent(existing.ocrPdfPath)) {
    const row = {
      ...existing,
      ...task,
      previousOcrStatus: existing.ocrStatus,
      ocrStatus: "ocr_reused_existing",
      processedAt: nowIso(nowFn)
    };
    const results = upsertByFileId(state.results, row);
    const failures = removeByFileId(state.failures, row);
    const summary = summarizeState({ ...state, results, failures, startedAt, finishedAt: nowFn() });
    await writeOcrState(paths, { ...state, results, failures, summary });
    await appendJournalEvent(paths.journalFile, {
      type: "reused",
      fileId: task.fileId ?? null,
      packageKey: task.packageKey ?? null,
      processedAt: row.processedAt
    });
    return { ok: true, status: "reused", row };
  }

  try {
    if (!task.selectedPdfPath) {
      return recordTaskFailure({
        task,
        reason: "missing_selected_pdf_path",
        error: new Error("OCR task is missing selectedPdfPath."),
        paths,
        nowFn
      });
    }
    if (!await fileExistsWithContent(task.selectedPdfPath)) {
      return recordTaskFailure({
        task,
        reason: "source_pdf_missing",
        error: new Error(`Selected PDF is missing or empty: ${task.selectedPdfPath}`),
        paths,
        nowFn
      });
    }
    if (!await isPdfFile(task.selectedPdfPath)) {
      return recordTaskFailure({
        task,
        reason: "invalid_pdf_magic",
        error: new Error(`Selected file is not a PDF: ${task.selectedPdfPath}`),
        paths,
        nowFn
      });
    }

    const ocrEnv = buildOcrEnvironment();
    const inspected = await inspectForAction({ task, inspectFn, execFileFn, ocrEnv, nowFn });
    if (!inspected.ok) {
      const failures = upsertByFileId(state.failures, inspected.result);
      const summary = summarizeState({ ...state, failures, startedAt, finishedAt: nowFn() });
      await writeOcrState(paths, { ...state, failures, summary });
      await appendJournalEvent(paths.journalFile, {
        type: "failure",
        reason: inspected.result.ocrStatus,
        fileId: task.fileId ?? null,
        packageKey: task.packageKey ?? null,
        processedAt: inspected.result.processedAt
      });
      return { ok: false, status: "failed", row: inspected.result };
    }

    const outputPdfPath = outputPdfPathFor(task, paths);
    let finalInspection = inspected.inspection;
    let ocrStatus = "ocr_skipped_existing_text";
    let ocrProfile = "pass-through";
    if (inspected.action === "pass_through") {
      await copyFileAtomic(task.selectedPdfPath, outputPdfPath);
    } else {
      finalInspection = await runOcrMyPdf({
        task,
        outputPdfPath,
        initialInspection: inspected.inspection,
        execFileFn,
        runOcrFn,
        inspectFn,
        ocrEnv
      });
      ocrStatus = "ocr_completed";
      ocrProfile = OCR_PROFILE;
    }

    const row = await successRow(task, {
      ocrPdfPath: outputPdfPath,
      ocrStatus,
      ocrProfile,
      inspection: finalInspection,
      selectedPdfRetention: SCAN_CONFIG.hsmtYcktSelectedPdfRetention,
      nowFn
    });
    const results = upsertByFileId(state.results, row);
    const failures = removeByFileId(state.failures, row);
    const summary = summarizeState({ ...state, results, failures, startedAt, finishedAt: nowFn() });
    await writeOcrState(paths, { ...state, results, failures, summary });
    await appendJournalEvent(paths.journalFile, {
      type: "success",
      status: ocrStatus,
      fileId: task.fileId ?? null,
      packageKey: task.packageKey ?? null,
      processedAt: row.processedAt
    });
    return { ok: true, status: ocrStatus, row };
  } catch (error) {
    return recordTaskFailure({
      task,
      reason: failureReason(error),
      error,
      paths,
      nowFn
    });
  }
}

export function buildHsmtYcktOcrTask(row, {
  runId,
  index = 0
} = {}) {
  const fingerprint = row.selectedPdfSha256 || row.sourceSha256 || row.fileId || index;
  return {
    type: OCR_TASK_TYPE,
    worker: "hsmtOcr",
    runId,
    taskId: `${safeBaseName(row.packageKey || row.notifyNo || "UNKNOWN")}::${safeBaseName(row.fileId || index)}::${safeBaseName(fingerprint)}`,
    packageKey: row.packageKey ?? row.notifyNo ?? null,
    packageId: row.packageId ?? null,
    notifyNo: row.notifyNo ?? null,
    fileId: row.fileId ?? null,
    fileName: row.fileName ?? row.remoteFileName ?? null,
    sourcePhase: row.sourcePhase ?? row.phase ?? null,
    sourceType: row.sourceType ?? null,
    selectedPdfPath: row.selectedPdfPath ?? null,
    selectedPdfSha256: row.selectedPdfSha256 ?? null,
    sourceSha256: row.sourceSha256 ?? null,
    sourcePath: row.sourcePath ?? null,
    score: row.score ?? row.candidateScore ?? null,
    selectionReasons: row.selectionReasons ?? row.reasons ?? [],
    publishedAt: new Date().toISOString()
  };
}

export function selectRowsForHsmtYcktOcr(manifestRows, {
  limit = null
} = {}) {
  const tasks = [];
  const skips = [];
  const seen = new Set();
  for (const [index, row] of manifestRows.entries()) {
    if (limit !== null && tasks.length >= limit) {
      skips.push({ ...row, reason: "limit_exceeded" });
      continue;
    }
    if (row?.status !== "selected") {
      skips.push({ ...row, reason: "not_selected" });
      continue;
    }
    if (!row.selectedPdfPath) {
      skips.push({ ...row, reason: "missing_selected_pdf_path" });
      continue;
    }
    const key = `${row.fileId ?? ""}|${row.selectedPdfSha256 ?? row.selectedPdfPath}`;
    if (seen.has(key)) {
      skips.push({ ...row, reason: "duplicate_ocr_task" });
      continue;
    }
    seen.add(key);
    tasks.push({ row, index });
  }
  return { tasks, skips };
}

export async function checkHsmtYcktOcrDependencies({
  execFileFn = execFileAsync,
  config = SCAN_CONFIG
} = {}) {
  const env = buildOcrEnvironment({
    extraPaths: config.hsmtYcktOcrExtraPaths,
    tessdataPrefix: config.hsmtYcktTessdataPrefix
  });
  const timeout = 30000;

  await execFileFn(config.hsmtYcktPythonPath, ["-c", "import pdfplumber; print('pdfplumber')"], {
    timeout,
    env
  });
  await execFileFn("ocrmypdf", ["--version"], { timeout, env });

  const languages = await execFileFn("tesseract", ["--list-langs"], { timeout, env });
  const langOutput = `${languages?.stdout ?? ""}\n${languages?.stderr ?? ""}`;
  const requiredLang = config.hsmtYcktOcrLanguages || "vie";
  if (!langOutput.split(/\s+/).includes(requiredLang)) {
    throw new Error(`Tesseract language is missing: ${requiredLang}`);
  }

  const candidates = ["gswin64c", "gswin32c", "gs"];
  let lastError = null;
  for (const command of candidates) {
    try {
      await execFileFn(command, ["--version"], { timeout, env });
      return { ok: true, ghostscriptCommand: command };
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Ghostscript is unavailable: ${lastError?.message ?? "not found"}`);
}

export async function readHsmtYcktDownloadManifest(filePath = join(OUTPUT_PATHS.hsmtFileDownloadDir, "yckt-download-manifest.ndjson")) {
  return readRecordsFile(filePath);
}
