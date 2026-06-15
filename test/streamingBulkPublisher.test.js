import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildFinalFilteredRecords,
  createSeenRecordKeys,
  filterNewPageRecords
} from "../src/microservices/streamingBulkPublisher.js";

function row(id) {
  return { id: `id-${id}`, notifyNo: `IB${id}` };
}

test("streaming bulk skips publishing records already present in filtered output", () => {
  const counters = { duplicateTasksSkipped: 0 };
  const existingRecords = [row(1), row(2)];
  const seenRecordKeys = createSeenRecordKeys(existingRecords);

  const page = filterNewPageRecords({
    pageNumber: 0,
    records: [row(1), row(3), row(3)]
  }, seenRecordKeys, counters);

  assert.deepEqual(page.records.map((record) => record.id), ["id-3"]);
  assert.equal(counters.duplicateTasksSkipped, 2);
});

test("streaming bulk republishes records changed after the last filtered output", () => {
  const counters = { duplicateTasksSkipped: 0 };
  const existingRecords = [
    {
      ...row(1),
      sourceUpdatedAt: "2026-06-01T00:00:00.000Z",
      sourceChangeHash: "old"
    }
  ];
  const seenRecordKeys = createSeenRecordKeys(existingRecords);

  const page = filterNewPageRecords({
    pageNumber: 0,
    records: [
      {
        ...row(1),
        bidName: "updated",
        sourceUpdatedAt: "2026-06-02T00:00:00.000Z",
        sourceChangeHash: "new"
      }
    ]
  }, seenRecordKeys, counters);

  assert.deepEqual(page.records.map((record) => record.id), ["id-1"]);
  assert.equal(page.records[0].bidName, "updated");
  assert.equal(counters.duplicateTasksSkipped, 0);
});

test("streaming bulk keeps incremental filtered records merged with existing records", () => {
  const existingRecords = [row(1), row(2)];
  const crawledRecords = [row(3), row(2)];

  const result = buildFinalFilteredRecords(existingRecords, crawledRecords);

  assert.deepEqual(result.records.map((record) => record.id), ["id-3", "id-1", "id-2"]);
  assert.equal(result.merge.duplicateExistingSkipped, 1);
  assert.equal(result.merge.finalRecords, 3);
});
