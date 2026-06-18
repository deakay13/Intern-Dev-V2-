import assert from "node:assert/strict";
import test from "node:test";
import {
  buildYcktSelectionPlan,
  collectYcktCandidatesFromRecord
} from "../src/scan/hsmtYcktFileSelector.js";

test("YCKT selector prefers fileTech and quarantines negative/design files", () => {
  const row = {
    id: "package-1",
    notifyNo: "IB2600000001",
    hsmt: {
      bidoInvBiddingDTO: [
        {
          id: "dto-1",
          chapterCode: "P2",
          formCode: "FORM",
          formValue: JSON.stringify({
            fileTech: [
              { fileId: "tech-file", fileName: "Chuong V - Yeu cau ky thuat.pdf" }
            ],
            file: [
              { fileId: "decision-file", fileName: "Quyet dinh phe duyet.pdf" }
            ],
            sharedFiles: ["shared-file"],
            fileDesign01: [
              { fileId: "design-file", fileName: "YCKT ban ve thiet ke.pdf" }
            ]
          })
        }
      ]
    }
  };

  const { candidates, stats } = collectYcktCandidatesFromRecord(row, {
    sourceGroup: "ttc-ldt",
    allowedChapterCodes: new Set(["P2"])
  });
  const byId = new Map(candidates.map((candidate) => [candidate.fileId, candidate]));

  assert.equal(stats.parsedFormValue, 1);
  assert.equal(byId.get("tech-file").candidateDecision, "candidate");
  assert.equal(byId.get("tech-file").primarySourceRole, "fileTech");
  assert.equal(byId.get("decision-file").candidateDecision, "skipped_by_filename_score");
  assert.equal(byId.get("design-file").candidateDecision, "skipped_by_role");

  const plan = buildYcktSelectionPlan(candidates);
  assert.equal(plan.selectionRows.length, 1);
  assert.equal(plan.selectionRows[0].selectedFileId, "tech-file");
  assert.equal(plan.selectionRows[0].downloadCandidateCount, 1);
});

test("YCKT selector merges duplicate fileId roles and keeps highest role", () => {
  const row = {
    id: "package-2",
    notifyNo: "IB2600000002",
    hsmt: {
      bidoInvBiddingDTO: [
        {
          id: "dto-1",
          chapterCode: "P2",
          formValue: JSON.stringify({
            sharedFiles: ["same-file"],
            fileTech: [
              { fileId: "same-file", fileName: "YCKT.pdf" }
            ]
          })
        }
      ]
    }
  };

  const { candidates } = collectYcktCandidatesFromRecord(row, {
    sourceGroup: "ttc-ldt",
    allowedChapterCodes: new Set(["P2"])
  });

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].primarySourceRole, "fileTech");
  assert.deepEqual(new Set(candidates[0].sourceRoles), new Set(["sharedFiles", "fileTech", "unknown"]));
  assert.equal(candidates[0].fileName, "YCKT.pdf");
});
