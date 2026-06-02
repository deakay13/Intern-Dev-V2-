import assert from "node:assert/strict";
import { test } from "node:test";
import {
  groupRecordsByDetailApi,
  mergeIncrementalRecords
} from "../src/scan/fetchBulkGzip.js";
import {
  buildDetailPayload,
  buildEndpointWithRuntimeToken,
  getDetailEndpointKey
} from "../src/scan/fetchDetailGzip.js";

function row(id) {
  return {
    id: String(id),
    notifyId: String(id),
    notifyNo: `IB${String(id).padStart(4, "0")}`,
    status: "01",
    statusForNotify: "CNTTT"
  };
}

function ids(records) {
  return records.map((record) => record.id);
}

test("prepends only records missing from existing filtered data", () => {
  const existing = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(row);
  const crawled = [1, 2, 3, 4, 11, 12, 13, 14].map(row);

  const { records, summary } = mergeIncrementalRecords(existing, crawled);

  assert.deepEqual(ids(records), [
    "11", "12", "13", "14", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"
  ]);
  assert.equal(summary.newRecords, 4);
  assert.equal(summary.duplicateExistingSkipped, 4);
  assert.equal(summary.finalRecords, 14);
});

test("keeps existing order when crawl contains only existing records", () => {
  const existing = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(row);
  const crawled = [1, 2, 3, 4].map(row);

  const { records, summary } = mergeIncrementalRecords(existing, crawled);

  assert.deepEqual(ids(records), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  assert.equal(summary.newRecords, 0);
  assert.equal(summary.duplicateExistingSkipped, 4);
  assert.equal(summary.finalRecords, 10);
});

test("prepends all crawled records when none exist yet", () => {
  const existing = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(row);
  const crawled = [11, 12, 13, 14].map(row);

  const { records, summary } = mergeIncrementalRecords(existing, crawled);

  assert.deepEqual(ids(records), [
    "11", "12", "13", "14", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"
  ]);
  assert.equal(summary.newRecords, 4);
  assert.equal(summary.duplicateExistingSkipped, 0);
  assert.equal(summary.finalRecords, 14);
});

test("maps bidForm values to the expected detail endpoint families", () => {
  for (const bidForm of ["CGTT", "CHCT", "DTHC", "DTRR", "TVCN"]) {
    assert.equal(getDetailEndpointKey(bidForm), "ldt");
  }

  assert.equal(getDetailEndpointKey("KHAC"), "vkAdb");
  assert.equal(getDetailEndpointKey("CGTTRG"), "onlineReoffer");
  assert.equal(getDetailEndpointKey("UNKNOWN"), null);
});

test("groups filtered records into the three detail API file groups", () => {
  const records = [
    { id: "1", bidForm: "CGTT" },
    { id: "2", bidForm: "CHCT" },
    { id: "3", bidForm: "DTHC" },
    { id: "4", bidForm: "DTRR" },
    { id: "5", bidForm: "TVCN" },
    { id: "6", bidForm: "KHAC" },
    { id: "7", bidForm: "CGTTRG" }
  ];

  const groups = groupRecordsByDetailApi(records);

  assert.deepEqual(groups.get("ldt").map((record) => record.id), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(groups.get("vkAdb").map((record) => record.id), ["6"]);
  assert.deepEqual(groups.get("onlineReoffer").map((record) => record.id), ["7"]);
});

test("adds runtime token only to detail endpoints that expose a token parameter", () => {
  const tokenUrl = buildEndpointWithRuntimeToken(
    "https://example.test/services/lcnt_tbmt_ttc_ldt?token=",
    "abc123"
  );
  const noTokenUrl = buildEndpointWithRuntimeToken(
    "https://example.test/services/online-reoffer/detail",
    "abc123"
  );

  assert.equal(tokenUrl, "https://example.test/services/lcnt_tbmt_ttc_ldt?token=abc123");
  assert.equal(noTokenUrl, "https://example.test/services/online-reoffer/detail");
});

test("builds detail payload from filtered search fields", () => {
  assert.deepEqual(
    buildDetailPayload({
      id: "id-1",
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidForm: "DTRR",
      ignored: "value"
    }),
    {
      id: "id-1",
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidForm: "DTRR"
    }
  );
});
