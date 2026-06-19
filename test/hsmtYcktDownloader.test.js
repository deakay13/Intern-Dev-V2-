import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { basename, join } from "node:path";
import test from "node:test";
import {
  buildYcktDownloadUrl,
  downloadSelectedYcktFiles,
  inspectPdfFile,
  resolveYcktRemoteFileInfo,
  streamResponseToFile,
  ycktDownloadOutputPaths
} from "../src/scan/hsmtYcktDownloader.js";

async function removeTempDir(root) {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await fs.rm(root, { recursive: true, force: true });
      return;
    } catch (error) {
      if (attempt === 5) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 50));
    }
  }
}

async function readNdjsonRows(filePath) {
  return (await fs.readFile(filePath, "utf8"))
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function ycktCandidate(overrides = {}) {
  return {
    packageKey: "IB-TEST",
    packageId: "pkg-test",
    notifyNo: "IB-TEST",
    sourceGroup: "ttc-ldt",
    sourcePhase: "P2",
    fileId: "file-test",
    fileName: "YCKT.pdf",
    fileExt: ".pdf",
    primarySourceRole: "fileTech",
    sourceRoles: ["fileTech"],
    sourcePaths: ["formValue.fileTech"],
    candidateScore: 140,
    candidateDecision: "candidate",
    selectionStatus: "selected",
    selectionConfidence: "high",
    selectionReasons: ["positive:yckt"],
    ...overrides
  };
}

test("builds query-based file download URL", () => {
  assert.equal(
    buildYcktDownloadUrl("abc", "http://localhost:1234/api/download/file/browser/public?fileId="),
    "http://localhost:1234/api/download/file/browser/public?fileId=abc"
  );
});

test("resolves generated remote file info with HEAD and reuses cache", async () => {
  const remoteInfoCache = {};
  let calls = 0;

  async function fetchFn(_url, options) {
    calls += 1;
    assert.equal(options.method, "HEAD");
    return new Response(null, {
      status: 200,
      headers: {
        "content-disposition": "attachment; filename*=UTF-8''YCKT%20remote.pdf",
        "content-length": "123",
        "content-type": "application/pdf"
      }
    });
  }

  const entry = ycktCandidate({
    fileId: "generated-id",
    fileName: "generated-id.bin",
    fileExt: ".bin"
  });
  const resolved = await resolveYcktRemoteFileInfo({
    entry,
    fetchFn,
    remoteInfoCache,
    fileUrl: "http://localhost/download?fileId="
  });
  const cached = await resolveYcktRemoteFileInfo({
    entry,
    fetchFn: async () => {
      throw new Error("cache should be used");
    },
    remoteInfoCache,
    fileUrl: "http://localhost/download?fileId="
  });

  assert.equal(resolved.ok, true);
  assert.equal(resolved.entry.fileName, "YCKT remote.pdf");
  assert.equal(remoteInfoCache["generated-id"].fileExt, ".pdf");
  assert.equal(cached.cacheHit, true);
  assert.equal(cached.entry.fileName, "YCKT remote.pdf");
  assert.equal(calls, 1);
});

test("streams response to file and validates PDF magic", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-yckt-stream-"));
  const filePath = join(root, "file.pdf");

  t.after(async () => {
    await removeTempDir(root);
  });

  await streamResponseToFile(new Response("%PDF-1.4\nbody"), filePath, { requirePdf: true });
  const validation = await inspectPdfFile(filePath);

  assert.equal(validation.valid, true);
});

test("downloads direct PDF candidate and writes selected PDF manifest", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-yckt-download-"));
  const paths = ycktDownloadOutputPaths(root);

  t.after(async () => {
    await removeTempDir(root);
  });

  async function fetchFn(_url, options) {
    assert.equal(options.method, "GET");
    return new Response("%PDF-1.4\nbody", {
      status: 200,
      headers: { "content-type": "application/pdf" }
    });
  }

  const summary = await downloadSelectedYcktFiles({
    paths,
    fetchFn,
    useRemoteInfoCache: false,
    selectionRows: [
      {
        packageKey: "IB1",
        candidates: [
          ycktCandidate({ packageKey: "IB1", packageId: "pkg-1", notifyNo: "IB1", fileId: "file-1" })
        ]
      }
    ]
  });

  assert.equal(summary.selected, 1);
  const rows = (await fs.readFile(paths.downloadManifestFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
  assert.equal(rows[0].sourceType, "pdf");
  assert.equal(rows[0].contentValidationStatus, "valid_pdf");
  assert.equal(await fs.readFile(rows[0].selectedPdfPath, "utf8"), "%PDF-1.4\nbody");
});

test("downloads archive candidate and extracts selected YCKT PDF", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-yckt-archive-download-"));
  const paths = ycktDownloadOutputPaths(root);
  const execCalls = [];

  t.after(async () => {
    await removeTempDir(root);
  });

  async function fetchFn() {
    return new Response("archive-bytes", {
      status: 200,
      headers: { "content-type": "application/zip" }
    });
  }

  async function execFileFn(_tool, args) {
    execCalls.push(args);
    if (args[0] === "l") {
      return {
        stdout: [
          "Path = source.zip",
          "",
          "Path = docs/YCKT.pdf",
          "Folder = -",
          "",
          "Path = docs/ban ve.pdf",
          "Folder = -"
        ].join("\n")
      };
    }
    if (args[0] === "e") {
      const outputArg = args.find((arg) => String(arg).startsWith("-o"));
      const outputDir = outputArg.slice(2);
      await fs.mkdir(outputDir, { recursive: true });
      await fs.writeFile(join(outputDir, basename(args[2])), "%PDF-1.7\nfrom archive");
      return { stdout: "" };
    }
    throw new Error("unexpected execFile call");
  }

  const summary = await downloadSelectedYcktFiles({
    paths,
    fetchFn,
    execFileFn,
    useRemoteInfoCache: false,
    selectionRows: [
      {
        packageKey: "IB2",
        candidates: [
          ycktCandidate({
            packageKey: "IB2",
            packageId: "pkg-2",
            notifyNo: "IB2",
            sourceGroup: "detail",
            sourcePhase: "P1",
            fileId: "file-zip",
            fileName: "YCKT.zip",
            fileExt: ".zip"
          })
        ]
      }
    ]
  });

  assert.equal(summary.selected, 1);
  assert.equal(execCalls[1][2], "docs/YCKT.pdf");
  const rows = (await fs.readFile(paths.downloadManifestFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
  assert.equal(rows[0].sourceType, "archive");
  assert.equal(rows[0].archiveEntry, "docs/YCKT.pdf");
  assert.equal(await fs.readFile(rows[0].selectedPdfPath, "utf8"), "%PDF-1.7\nfrom archive");
});

test("retries retryable download failures before writing manifest", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-yckt-retry-download-"));
  const paths = ycktDownloadOutputPaths(root);
  let calls = 0;

  t.after(async () => {
    await removeTempDir(root);
  });

  async function fetchFn() {
    calls += 1;
    if (calls === 1) {
      return new Response("temporary failure", { status: 500 });
    }
    return new Response("%PDF-1.4\nbody", {
      status: 200,
      headers: { "content-type": "application/pdf" }
    });
  }

  const summary = await downloadSelectedYcktFiles({
    paths,
    fetchFn,
    useRemoteInfoCache: false,
    maxAttempts: 2,
    retryDelayMs: 0,
    selectionRows: [
      {
        packageKey: "IB3",
        candidates: [
          ycktCandidate({ packageKey: "IB3", packageId: "pkg-3", notifyNo: "IB3", fileId: "file-retry" })
        ]
      }
    ]
  });

  assert.equal(summary.selected, 1);
  assert.equal(calls, 2);
  const rows = (await fs.readFile(paths.downloadManifestFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
  assert.equal(rows[0].downloadAttempts, 2);
});

test("normalizes invalid retry configuration to one attempt", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-yckt-invalid-retry-"));
  const paths = ycktDownloadOutputPaths(root);
  let calls = 0;

  t.after(async () => {
    await removeTempDir(root);
  });

  const summary = await downloadSelectedYcktFiles({
    paths,
    fetchFn: async () => {
      calls += 1;
      return new Response("temporary failure", { status: 500 });
    },
    useRemoteInfoCache: false,
    maxAttempts: Number.NaN,
    retryDelayMs: -10,
    selectionRows: [
      {
        packageKey: "IB-INVALID-RETRY",
        candidates: [
          ycktCandidate({ packageKey: "IB-INVALID-RETRY", fileId: "file-invalid-retry" })
        ]
      }
    ]
  });

  const failureRows = (await fs.readFile(paths.downloadFailuresFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));

  assert.equal(calls, 1);
  assert.equal(summary.failed, 1);
  assert.equal(failureRows[0].reason, "download_failed");
});

test("falls back to the next candidate when primary PDF is invalid", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-yckt-fallback-download-"));
  const paths = ycktDownloadOutputPaths(root);

  t.after(async () => {
    await removeTempDir(root);
  });

  async function fetchFn(url) {
    if (String(url).includes("bad-file")) {
      return new Response("not a pdf", { status: 200 });
    }
    return new Response("%PDF-1.4\nfallback", { status: 200 });
  }

  const summary = await downloadSelectedYcktFiles({
    paths,
    fetchFn,
    useRemoteInfoCache: false,
    maxAttempts: 1,
    selectionRows: [
      {
        packageKey: "IB4",
        candidates: [
          ycktCandidate({ packageKey: "IB4", fileId: "bad-file", candidateScore: 150 }),
          ycktCandidate({ packageKey: "IB4", fileId: "good-file", candidateScore: 140 })
        ]
      }
    ]
  });

  const manifestRows = await readNdjsonRows(paths.downloadManifestFile);
  const failureRows = await readNdjsonRows(paths.downloadFailuresFile);

  assert.equal(summary.selected, 1);
  assert.equal(summary.failed, 1);
  assert.equal(manifestRows[0].fileId, "good-file");
  assert.equal(failureRows[0].fileId, "bad-file");
  assert.equal(failureRows[0].reason, "invalid_pdf_magic");
});

test("records missing 7z as archive failure", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-yckt-missing-7z-"));
  const paths = ycktDownloadOutputPaths(root);

  t.after(async () => {
    await removeTempDir(root);
  });

  async function execFileFn() {
    const error = new Error("missing 7z");
    error.code = "ENOENT";
    throw error;
  }

  const summary = await downloadSelectedYcktFiles({
    paths,
    fetchFn: async () => new Response("archive", { status: 200 }),
    execFileFn,
    useRemoteInfoCache: false,
    selectionRows: [
      {
        packageKey: "IB5",
        candidates: [
          ycktCandidate({ packageKey: "IB5", fileId: "zip-missing-7z", fileName: "YCKT.zip", fileExt: ".zip" })
        ]
      }
    ]
  });

  const failureRows = (await fs.readFile(paths.downloadFailuresFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));

  assert.equal(summary.selected, 0);
  assert.equal(summary.failed, 1);
  assert.equal(failureRows[0].reason, "missing_7z");
});

test("records ambiguous archive PDFs as selection skip", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-yckt-ambiguous-archive-"));
  const paths = ycktDownloadOutputPaths(root);

  t.after(async () => {
    await removeTempDir(root);
  });

  async function execFileFn(_tool, args) {
    assert.equal(args[0], "l");
    return {
      stdout: [
        "Path = source.zip",
        "",
        "Path = docs/YCKT-1.pdf",
        "Folder = -",
        "",
        "Path = docs/YCKT-2.pdf",
        "Folder = -"
      ].join("\n")
    };
  }

  const summary = await downloadSelectedYcktFiles({
    paths,
    fetchFn: async () => new Response("archive", { status: 200 }),
    execFileFn,
    useRemoteInfoCache: false,
    selectionRows: [
      {
        packageKey: "IB6",
        candidates: [
          ycktCandidate({ packageKey: "IB6", fileId: "zip-ambiguous", fileName: "YCKT.zip", fileExt: ".zip" })
        ]
      }
    ]
  });

  const skipRows = (await fs.readFile(paths.downloadSkipsFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));

  assert.equal(summary.selected, 0);
  assert.equal(summary.failed, 0);
  assert.equal(summary.skipped, 1);
  assert.equal(skipRows[0].reason, "ambiguous_pdf_selection");
});
