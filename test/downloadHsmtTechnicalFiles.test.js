import assert from "node:assert/strict";
import test from "node:test";
import { getTechnicalRequirementVariant, outputPathForFile } from "../src/scan/downloadHsmtTechnicalFiles.js";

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
