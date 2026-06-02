import assert from "node:assert/strict";
import { test } from "node:test";
import { mapDetailImportRow } from "../src/db/detailRowMapper.js";

test("maps extracted detail and metadata into a raw SQL import row", () => {
  const row = mapDetailImportRow({
    runId: "11111111-1111-1111-1111-111111111111",
    group: { label: "ttc-ldt" },
    metadata: {
      id: "pkg-1",
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidForm: "CGTT"
    },
    detail: { name: "package detail" },
    index: 0
  });

  assert.equal(row.recordKey, "pkg-1");
  assert.equal(row.sourceGroup, "ttc-ldt");
  assert.equal(row.bidForm, "CGTT");
  assert.equal(row.payloadJson, "{\"name\":\"package detail\"}");
  assert.equal(row.payloadHash.length, 64);
});

test("falls back to stable group index key when metadata identifiers are missing", () => {
  const row = mapDetailImportRow({
    runId: "11111111-1111-1111-1111-111111111111",
    group: { label: "detail" },
    metadata: {},
    detail: {},
    index: 4
  });

  assert.equal(row.recordKey, "detail:5");
});
