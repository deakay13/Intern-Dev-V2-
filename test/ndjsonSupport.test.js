import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import {
  readRecordsFile,
  writeJson,
  writeNdjson
} from "../src/scan/gzipSupport.js";

test("writeNdjson writes one JSON record per line and readRecordsFile reads it back", async (t) => {
  const dir = await fs.mkdtemp(join(process.cwd(), "tmp-ndjson-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const filePath = join(dir, "records.ndjson");
  const rows = [
    { id: "A", notifyNo: "IB1" },
    { id: "B", notifyNo: "IB2" }
  ];

  await writeNdjson(filePath, rows);

  const text = await fs.readFile(filePath, "utf-8");
  assert.equal(text.split(/\r?\n/).filter(Boolean).length, 2);
  assert.deepEqual(await readRecordsFile(filePath), rows);
});

test("readRecordsFile falls back from missing ndjson path to legacy json array", async (t) => {
  const dir = await fs.mkdtemp(join(process.cwd(), "tmp-ndjson-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const legacyJsonPath = join(dir, "records.json");
  const rows = [{ id: "legacy", notifyNo: "IB0" }];
  await writeJson(legacyJsonPath, rows);

  assert.deepEqual(await readRecordsFile(join(dir, "records.ndjson")), rows);
});
