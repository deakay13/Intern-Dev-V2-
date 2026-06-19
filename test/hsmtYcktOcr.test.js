import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import {
  buildHsmtYcktOcrTask,
  buildOcrEnvironment,
  buildOcrMyPdfArgs,
  checkHsmtYcktOcrDependencies,
  processHsmtYcktOcrTask,
  selectRowsForHsmtYcktOcr
} from "../src/scan/hsmtYcktOcr.js";

async function tempRoot(t, prefix = "tmp-hsmt-ocr-") {
  const root = await fs.mkdtemp(join(process.cwd(), prefix));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return root;
}

function ocrPaths(root) {
  return {
    ocrDir: join(root, "ocr"),
    ocrPdfDir: join(root, "ocr-pdf")
  };
}

function selectedTask(pdfPath, overrides = {}) {
  return {
    type: "hsmt-yckt-ocr",
    taskId: "task-1",
    packageKey: "IB-001",
    packageId: "pkg-1",
    notifyNo: "IB-001",
    fileId: "file-1",
    fileName: "YCKT.pdf",
    sourcePhase: "P2",
    sourceType: "pdf",
    selectedPdfPath: pdfPath,
    selectedPdfSha256: "selected-sha",
    sourceSha256: "source-sha",
    ...overrides
  };
}

function textCompleteInspection({ pageCount = 2 } = {}) {
  return {
    classification: "text_complete",
    method: "mock",
    pageCount,
    inspectedPageCount: pageCount,
    totalTextCharCount: 500,
    totalWordCount: 80,
    totalImageCount: 0,
    needsOcrPageCount: 0,
    pages: Array.from({ length: pageCount }, (_value, index) => ({
      page: index + 1,
      textCharCount: Math.floor(500 / pageCount),
      wordCount: Math.floor(80 / pageCount),
      imageCount: 0,
      needsOcr: false
    }))
  };
}

function scanOnlyInspection() {
  return {
    classification: "scan_only",
    method: "mock",
    pageCount: 1,
    inspectedPageCount: 1,
    totalTextCharCount: 0,
    totalWordCount: 0,
    totalImageCount: 1,
    needsOcrPageCount: 1,
    pages: [
      { page: 1, textCharCount: 0, wordCount: 0, imageCount: 1, needsOcr: true }
    ]
  };
}

test("buildOcrMyPdfArgs keeps V1 OCR profile", () => {
  assert.deepEqual(
    buildOcrMyPdfArgs("in.pdf", "out.pdf", { languages: "vie", jobs: 2 }),
    [
      "--mode", "skip",
      "--output-type", "pdf",
      "-O", "0",
      "-l", "vie",
      "-j", "2",
      "--fast-web-view", "0",
      "--skip-big", "3",
      "--tesseract-timeout", "15",
      "in.pdf",
      "out.pdf"
    ]
  );
});

test("buildOcrEnvironment appends OCR paths and tessdata prefix", () => {
  const env = buildOcrEnvironment({
    baseEnv: { PATH: "base" },
    extraPaths: "C:\\OCR",
    tessdataPrefix: "C:\\tessdata"
  });

  assert.equal(env.PATH.startsWith("C:\\OCR;"), true);
  assert.equal(env.TESSDATA_PREFIX, "C:\\tessdata");
});

test("selectRowsForHsmtYcktOcr publishes only selected rows with selectedPdfPath", () => {
  const selected = selectRowsForHsmtYcktOcr([
    { status: "selected", fileId: "a", selectedPdfPath: "a.pdf", selectedPdfSha256: "sha-a" },
    { status: "downloaded", fileId: "b", selectedPdfPath: null },
    { status: "selected", fileId: "c" },
    { status: "selected", fileId: "a", selectedPdfPath: "a.pdf", selectedPdfSha256: "sha-a" }
  ]);

  assert.equal(selected.tasks.length, 1);
  assert.equal(selected.tasks[0].row.fileId, "a");
  assert.deepEqual(selected.skips.map((row) => row.reason), [
    "not_selected",
    "missing_selected_pdf_path",
    "duplicate_ocr_task"
  ]);
});

test("buildHsmtYcktOcrTask maps download manifest metadata", () => {
  const task = buildHsmtYcktOcrTask({
    packageKey: "IB",
    packageId: "pkg",
    notifyNo: "IB",
    fileId: "file",
    fileName: "YCKT.pdf",
    sourcePhase: "P2",
    sourceType: "pdf",
    selectedPdfPath: "selected.pdf",
    selectedPdfSha256: "sha"
  }, { runId: "run-1", index: 0 });

  assert.equal(task.type, "hsmt-yckt-ocr");
  assert.equal(task.worker, "hsmtOcr");
  assert.equal(task.runId, "run-1");
  assert.equal(task.selectedPdfPath, "selected.pdf");
  assert.equal(task.selectedPdfSha256, "sha");
});

test("processHsmtYcktOcrTask pass-throughs PDF with existing text", async (t) => {
  const root = await tempRoot(t);
  const pdfPath = join(root, "selected.pdf");
  await fs.writeFile(pdfPath, "%PDF-1.4\ntext pdf", "utf-8");
  let ocrCalls = 0;

  const result = await processHsmtYcktOcrTask({
    task: selectedTask(pdfPath),
    paths: ocrPaths(root),
    inspectFn: async () => textCompleteInspection(),
    runOcrFn: async () => {
      ocrCalls += 1;
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.row.ocrStatus, "ocr_skipped_existing_text");
  assert.equal(ocrCalls, 0);
  assert.equal(await fs.readFile(result.row.ocrPdfPath, "utf-8"), "%PDF-1.4\ntext pdf");
});

test("processHsmtYcktOcrTask runs OCR for scanned PDF and verifies output", async (t) => {
  const root = await tempRoot(t);
  const pdfPath = join(root, "scan.pdf");
  await fs.writeFile(pdfPath, "%PDF-1.4\nscan pdf", "utf-8");
  let ocrCalls = 0;

  const result = await processHsmtYcktOcrTask({
    task: selectedTask(pdfPath, { fileId: "scan-file", selectedPdfSha256: "scan-sha" }),
    paths: ocrPaths(root),
    inspectFn: async ({ pdfPath: inspectedPath }) => (
      inspectedPath.endsWith(".tmp.pdf") ? textCompleteInspection({ pageCount: 1 }) : scanOnlyInspection()
    ),
    runOcrFn: async ({ outputPdfPath }) => {
      ocrCalls += 1;
      await fs.writeFile(outputPdfPath, "%PDF-1.4\nocr pdf", "utf-8");
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.row.ocrStatus, "ocr_completed");
  assert.equal(result.row.pdfTextClassification, "text_complete");
  assert.equal(ocrCalls, 1);
  assert.equal(await fs.readFile(result.row.ocrPdfPath, "utf-8"), "%PDF-1.4\nocr pdf");
});

test("processHsmtYcktOcrTask records invalid PDF magic as failure", async (t) => {
  const root = await tempRoot(t);
  const pdfPath = join(root, "not-pdf.pdf");
  await fs.writeFile(pdfPath, "not a pdf", "utf-8");

  const result = await processHsmtYcktOcrTask({
    task: selectedTask(pdfPath),
    paths: ocrPaths(root),
    inspectFn: async () => textCompleteInspection()
  });

  assert.equal(result.ok, false);
  assert.equal(result.row.ocrStatus, "invalid_pdf_magic");
  const failures = await fs.readFile(join(root, "ocr", "hsmt-yckt-ocr-failures.ndjson"), "utf-8");
  assert.match(failures, /invalid_pdf_magic/);
});

test("processHsmtYcktOcrTask reuses existing OCR output by file hash", async (t) => {
  const root = await tempRoot(t);
  const pdfPath = join(root, "selected.pdf");
  await fs.writeFile(pdfPath, "%PDF-1.4\ntext pdf", "utf-8");
  const paths = ocrPaths(root);

  const first = await processHsmtYcktOcrTask({
    task: selectedTask(pdfPath),
    paths,
    inspectFn: async () => textCompleteInspection()
  });
  const second = await processHsmtYcktOcrTask({
    task: selectedTask(pdfPath),
    paths,
    inspectFn: async () => {
      throw new Error("inspect should not run on reuse");
    }
  });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.row.ocrStatus, "ocr_reused_existing");
});

test("checkHsmtYcktOcrDependencies validates Python, OCRmyPDF, Tesseract, and Ghostscript", async () => {
  const calls = [];
  const execFileFn = async (command, args) => {
    calls.push([command, args]);
    if (command === "tesseract") {
      return { stdout: "List of available languages\neng\nvie\n", stderr: "" };
    }
    return { stdout: "ok", stderr: "" };
  };

  const result = await checkHsmtYcktOcrDependencies({ execFileFn });

  assert.equal(result.ok, true);
  assert.equal(calls.some(([command]) => command === "python"), true);
  assert.equal(calls.some(([command]) => command === "ocrmypdf"), true);
  assert.equal(calls.some(([command]) => command === "tesseract"), true);
});
