import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { OUTPUT_PATHS } from "../src/config/appConfig.js";
import {
  assertValidProcurementGroup,
  mapProcurementCrawlGroup,
  readProcurementCrawlGroup,
  resolveProcurementGroups
} from "../src/db/procurementCrawlSource.js";
import { writeNdjson } from "../src/scan/gzipSupport.js";

test("procurement crawl source reads required records and treats missing contractor-result as empty", async (t) => {
  const dir = await fs.mkdtemp(join(process.cwd(), "tmp-procurement-source-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const previous = {
    byBidFormDir: OUTPUT_PATHS.byBidFormDir,
    detailRawDir: OUTPUT_PATHS.detailRawDir,
    contractorResultRawDir: OUTPUT_PATHS.contractorResultRawDir
  };
  t.after(() => Object.assign(OUTPUT_PATHS, previous));

  OUTPUT_PATHS.byBidFormDir = join(dir, "metadata");
  OUTPUT_PATHS.detailRawDir = join(dir, "detail");
  OUTPUT_PATHS.contractorResultRawDir = join(dir, "contractor-result");

  await fs.mkdir(OUTPUT_PATHS.byBidFormDir, { recursive: true });
  await fs.mkdir(OUTPUT_PATHS.detailRawDir, { recursive: true });

  await writeNdjson(join(OUTPUT_PATHS.byBidFormDir, "detail.ndjson"), [{
    id: "notify-1",
    notifyId: "notify-1",
    notifyNo: "IB001",
    bidForm: "CGTTRG",
    statusForNotify: "CNTTT"
  }]);
  await writeNdjson(join(OUTPUT_PATHS.detailRawDir, "detail.ndjson"), [{
    bidId: "bid-1",
    notifyId: "notify-1",
    notifyNo: "IB001",
    bidName: "Goi thau"
  }]);

  const input = await readProcurementCrawlGroup("detail");
  assert.equal(input.groupKey, "detail");
  assert.equal(input.metadataRecords.length, 1);
  assert.equal(input.detailRecords.length, 1);
  assert.deepEqual(input.contractorResultRecords, []);

  const { mapped } = await mapProcurementCrawlGroup("detail");
  assert.equal(mapped.tables.ThongTinGoiThau[0].goiThauId, "bid-1");
  assert.equal(mapped.tables.ThongTinGoiThau[0].TrangThaiThongBao, "CNTTT");
});

test("procurement group resolver rejects unsupported groups", () => {
  assert.deepEqual(resolveProcurementGroups("all"), ["ttc-ldt", "ttc-vk-adb", "detail"]);
  assert.throws(() => assertValidProcurementGroup("bad-group"), /Unsupported procurement group/);
});
