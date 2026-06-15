import assert from "node:assert/strict";
import test from "node:test";
import { compareHsmtGroupSchemas } from "../src/scan/extractHsmtGzip.js";

test("compares equal HSMT group schemas", () => {
  const schemas = {
    detail: {
      rows: 1,
      topLevelKeys: ["a"],
      schemaPaths: ["$:object", "$.a:string"]
    },
    "ttc-ldt": {
      rows: 1,
      topLevelKeys: ["a"],
      schemaPaths: ["$:object", "$.a:string"]
    }
  };

  const comparison = compareHsmtGroupSchemas(schemas);

  assert.equal(comparison.comparable, true);
  assert.equal(comparison.sameSchema, true);
  assert.equal(comparison.topLevelKeysSame, true);
  assert.equal(comparison.diff.onlyInLeftCount, 0);
  assert.equal(comparison.diff.onlyInRightCount, 0);
});

test("reports HSMT schema differences", () => {
  const schemas = {
    detail: {
      rows: 1,
      topLevelKeys: ["a"],
      schemaPaths: ["$:object", "$.a:string"]
    },
    "ttc-ldt": {
      rows: 1,
      topLevelKeys: ["b"],
      schemaPaths: ["$:object", "$.b:number"]
    }
  };

  const comparison = compareHsmtGroupSchemas(schemas);

  assert.equal(comparison.sameSchema, false);
  assert.equal(comparison.topLevelKeysSame, false);
  assert.deepEqual(comparison.diff.onlyInLeftSample, ["$.a:string"]);
  assert.deepEqual(comparison.diff.onlyInRightSample, ["$.b:number"]);
});
