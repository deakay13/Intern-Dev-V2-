import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import {
  collectHsmtYcktCandidates,
  downloadHsmtTechnicalFiles,
  getTechnicalRequirementVariant,
  outputPathForFile,
  writeChunkNdjsonFile
} from "../src/scan/downloadHsmtTechnicalFiles.js";

test("matches technical requirement file name variants", () => {
  assert.equal(getTechnicalRequirementVariant("Mẫu số 03.Yêu cầu kỹ thuật.docx"), "yeu-cau-ky-thuat");
  assert.equal(getTechnicalRequirementVariant("YCKT.rar"), "yckt");
  assert.equal(getTechnicalRequirementVariant("TSKT.pdf"), "thong-so-ky-thuat");
  assert.equal(getTechnicalRequirementVariant("2026 - Yeu cau ky thuat chung.docx"), "yeu-cau-ky-thuat");
});

test("ignores unrelated file names", () => {
  assert.equal(getTechnicalRequirementVariant("QuyetDinhPheDuyetHSMT.pdf"), null);
  assert.equal(getTechnicalRequirementVariant("Mau hop dong.docx"), null);
});

test("stores downloaded HSMT files directly under their group folder", () => {
  const outputFile = outputPathForFile({
    group: "detail",
    notifyNo: "IB2600125125",
    fileNameBase: "Yêu cầu kỹ thuật__54fa5517-71a8-45ce-8915-ac8cee4ffe9b",
    extension: "docx"
  }).replaceAll("\\", "/");

  assert.match(
    outputFile,
    /\/05-hsmt\/files\/download\/detail\/IB2600125125__Y_u_c_u_k__thu_t__54fa5517-71a8-45ce-8915-ac8cee4ffe9b\.docx$/
  );
  assert.doesNotMatch(outputFile, /\/detail\/IB2600125125\//);
});

test("writes HSMT file chunks as one NDJSON file", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-hsmt-chunks-"));
  const outputFile = join(root, "technical-requirement-file-chunks.ndjson");

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  await writeChunkNdjsonFile([
    {
      chunkIndex: 0,
      startIndex: 0,
      endIndex: 1,
      files: [{ fileId: "file-1" }, { fileId: "file-2" }]
    }
  ], outputFile);

  const rows = (await fs.readFile(outputFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));

  assert.equal(rows.length, 1);
  assert.equal(rows[0].chunkIndex, 0);
  assert.equal(rows[0].totalFiles, 2);
  assert.deepEqual(rows[0].files.map((file) => file.fileId), ["file-1", "file-2"]);
});

test("collects YCKT candidates from custom HSMT source files", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-hsmt-yckt-source-"));
  const sourceFile = join(root, "ttc-ldt.ndjson");

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  await fs.writeFile(sourceFile, `${JSON.stringify({
    id: "pkg-1",
    notifyNo: "IB2600000001",
    hsmt: {
      bidoInvBiddingDTO: [
        {
          id: "dto-1",
          chapterCode: "P2",
          formValue: JSON.stringify({
            fileTech: [
              { fileId: "file-tech", fileName: "YCKT.pdf" }
            ],
            file: [
              { fileId: "file-qdd", fileName: "Quyet dinh.pdf" }
            ]
          })
        }
      ]
    }
  })}\n`, "utf8");

  const collected = await collectHsmtYcktCandidates({
    sources: [
      {
        group: "ttc-ldt",
        file: sourceFile,
        allowedChapterCodes: new Set(["P2"])
      }
    ]
  });

  const byId = new Map(collected.candidates.map((candidate) => [candidate.fileId, candidate]));
  assert.equal(collected.groups["ttc-ldt"].sourceRows, 1);
  assert.equal(byId.get("file-tech").candidateDecision, "candidate");
  assert.equal(byId.get("file-qdd").candidateDecision, "skipped_by_filename_score");
});

test("routes HSMT file download modes through mode handlers", async () => {
  const calls = [];
  const modeHandlers = {
    legacy: async (options) => {
      calls.push(["legacy", options]);
      return { mode: "legacy" };
    },
    compare: async (options) => {
      calls.push(["compare", options]);
      return { mode: "compare" };
    },
    "primary-yckt": async (options) => {
      calls.push(["primary-yckt", options]);
      return { mode: "primary-yckt" };
    }
  };

  assert.deepEqual(
    await downloadHsmtTechnicalFiles({ selectionMode: "compare", dryRun: true, limit: 7, modeHandlers }),
    { mode: "compare" }
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "compare");
  assert.deepEqual(calls[0][1], { dryRun: true, limit: 7 });

  assert.deepEqual(
    await downloadHsmtTechnicalFiles({ selectionMode: "primary-yckt", modeHandlers }),
    { mode: "primary-yckt" }
  );
  assert.equal(calls[1][0], "primary-yckt");

  await assert.rejects(
    () => downloadHsmtTechnicalFiles({ selectionMode: "invalid", modeHandlers }),
    /Unsupported HSMT file selection mode/
  );
});
