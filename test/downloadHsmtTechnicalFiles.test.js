import assert from "node:assert/strict";
import test from "node:test";
import { getTechnicalRequirementVariant } from "../src/scan/downloadHsmtTechnicalFiles.js";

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
