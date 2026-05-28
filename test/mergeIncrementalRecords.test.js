import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeIncrementalRecords } from "../src/scan/fetchBulkGzip.js";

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
