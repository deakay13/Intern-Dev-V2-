import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { getTechnicalRequirementVariant, outputPathForFile, writeChunkNdjsonFile } from "../src/scan/downloadHsmtTechnicalFiles.js";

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
