import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hasSmartSearchRecordChanged,
  groupRecordsByDetailApi,
  mergeIncrementalRecords,
  pickSearchFields,
  resolveSmartSearchUpdatedAt,
  SMART_SEARCH_FALLBACK_FIELDS
} from "../src/scan/fetchBulkGzip.js";
import {
  buildDetailPayload,
  buildEndpointWithRuntimeToken,
  detailGroupConcurrencyLimit,
  getDetailEndpointKey
} from "../src/scan/fetchDetailGzip.js";
import {
  buildContractorResultPayload,
  getContractorResultEndpointKey,
  getContractorResultEndpointKeyForBidForm
} from "../src/scan/detailContractorResultFetcher.js";
import { groupConcurrencyLimit } from "../src/scan/groupConcurrencyPlanner.js";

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

test("keeps updated records with the same key in incremental merge", () => {
  const existing = [
    {
      ...row(1),
      sourceUpdatedAt: "2026-06-01T00:00:00.000Z",
      sourceChangeVersion: "1",
      sourceChangeHash: "old"
    },
    row(2)
  ];
  const crawled = [
    {
      ...row(1),
      bidName: "Ten goi thau da cap nhat",
      sourceUpdatedAt: "2026-06-02T00:00:00.000Z",
      sourceChangeVersion: "2",
      sourceChangeHash: "new"
    }
  ];

  const { records, summary } = mergeIncrementalRecords(existing, crawled);

  assert.deepEqual(ids(records), ["1", "2"]);
  assert.equal(records[0].bidName, "Ten goi thau da cap nhat");
  assert.equal(summary.newRecords, 0);
  assert.equal(summary.updatedRecords, 1);
  assert.equal(summary.duplicateExistingSkipped, 0);
  assert.equal(summary.finalRecords, 2);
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

test("maps bidForm values to contractor-result endpoint families", () => {
  assert.equal(getContractorResultEndpointKey("ldt"), "expose");
  assert.equal(getContractorResultEndpointKey("vkAdb"), "expose");
  assert.equal(getContractorResultEndpointKey("onlineReoffer"), "detail");
  assert.equal(getContractorResultEndpointKey("unsupported"), null);

  for (const bidForm of ["CGTT", "CHCT", "DTHC", "DTRR", "TVCN"]) {
    assert.equal(getContractorResultEndpointKeyForBidForm(bidForm), "expose");
  }
  assert.equal(getContractorResultEndpointKeyForBidForm("KHAC"), "expose");
  assert.equal(getContractorResultEndpointKeyForBidForm("CGTTRG"), "detail");
  assert.equal(getContractorResultEndpointKeyForBidForm("UNKNOWN"), null);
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

test("keeps smart-search fallback fields for procurement mapping", () => {
  const picked = pickSearchFields({
    id: "id-1",
    notifyId: "notify-1",
    notifyNo: "IB001",
    bidForm: "CHCT",
    status: "01",
    statusForNotify: "CNTTT",
    bidCloseDate: "2026-06-04T08:00:00",
    bidOpenDate: "2026-06-04T09:00:00",
    investorName: "Chu dau tu",
    contractorName: ["Nha thau"],
    locations: [{ provName: "Ha Noi", districtName: "Thanh Xuan" }],
    planName: "Ke hoach",
    projectName: "Du an",
    bidEstimatePrice: 100,
    bidEstimatePriceUnit: "VND",
    contractPeriod: 30,
    contractPeriodUnit: "D",
    bidGuaranteeValue: 5,
    bidGuaranteeForm: "Bao lanh",
    decisionNo: "QD001",
    decisionAgency: "Co quan",
    notifyVersion: 3,
    publicDateKqlcnt: "2026-06-05T10:00:00Z",
    publicDate: "2026-06-04T10:00:00Z",
    winningPrice: 90,
    ignored: "value"
  });

  assert.equal(picked.bidCloseDate, "2026-06-04T08:00:00");
  assert.equal(picked.bidOpenDate, "2026-06-04T09:00:00");
  assert.equal(picked.investorName, "Chu dau tu");
  assert.deepEqual(picked.contractorName, ["Nha thau"]);
  assert.deepEqual(picked.locations, [{ provName: "Ha Noi", districtName: "Thanh Xuan" }]);
  assert.equal(picked.planName, "Ke hoach");
  assert.equal(picked.projectName, "Du an");
  assert.equal(picked.bidEstimatePrice, 100);
  assert.equal(picked.bidEstimatePriceUnit, "VND");
  assert.equal(picked.contractPeriod, 30);
  assert.equal(picked.contractPeriodUnit, "D");
  assert.equal(picked.bidGuaranteeValue, 5);
  assert.equal(picked.bidGuaranteeForm, "Bao lanh");
  assert.equal(picked.decisionNo, "QD001");
  assert.equal(picked.decisionAgency, "Co quan");
  assert.equal(picked.notifyVersion, 3);
  assert.equal(picked.sourceUpdatedAt, "2026-06-05T10:00:00.000Z");
  assert.equal(picked.sourceChangeVersion, "3");
  assert.equal(typeof picked.sourceChangeHash, "string");
  assert.equal(picked.winningPrice, 90);
  assert.equal(Object.hasOwn(picked, "ignored"), false);
});

test("detects smart-search record changes by source version time and hash", () => {
  assert.equal(
    resolveSmartSearchUpdatedAt({
      publicDate: "2026-06-01T08:00:00Z",
      publicDateKqlcnt: "2026-06-02T08:00:00Z"
    }),
    "2026-06-02T08:00:00.000Z"
  );

  assert.equal(
    hasSmartSearchRecordChanged(
      { ...row(1), sourceUpdatedAt: "2026-06-01T00:00:00.000Z", sourceChangeHash: "old" },
      { ...row(1), sourceUpdatedAt: "2026-06-02T00:00:00.000Z", sourceChangeHash: "new" }
    ),
    true
  );

  assert.equal(
    hasSmartSearchRecordChanged(
      { ...row(1), sourceUpdatedAt: "2026-06-02T00:00:00.000Z", sourceChangeHash: "new" },
      { ...row(1), sourceUpdatedAt: "2026-06-01T00:00:00.000Z", sourceChangeHash: "old" }
    ),
    false
  );
});

test("does not create null fallback fields when smart-search omits them", () => {
  const picked = pickSearchFields(row(1));

  for (const field of SMART_SEARCH_FALLBACK_FIELDS) {
    assert.equal(Object.hasOwn(picked, field), false, `Expected ${field} to be absent`);
  }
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

test("redistributes finished detail group request slots to ttc-ldt", () => {
  const base = {
    baseConcurrency: 3,
    totalConcurrency: 9,
    redistributionEnabled: true
  };

  assert.equal(detailGroupConcurrencyLimit({ ...base, groupLabel: "ttc-ldt", finishedGroupCount: 0 }), 3);
  assert.equal(detailGroupConcurrencyLimit({ ...base, groupLabel: "ttc-ldt", finishedGroupCount: 1 }), 6);
  assert.equal(detailGroupConcurrencyLimit({ ...base, groupLabel: "ttc-ldt", finishedGroupCount: 2 }), 9);
  assert.equal(detailGroupConcurrencyLimit({ ...base, groupLabel: "detail", finishedGroupCount: 2 }), 3);
  assert.equal(
    detailGroupConcurrencyLimit({ ...base, groupLabel: "ttc-ldt", finishedGroupCount: 2, redistributionEnabled: false }),
    3
  );
});

test("redistributes finished contractor-result group request slots to detail", () => {
  const base = {
    baseConcurrency: 3,
    totalConcurrency: 9,
    redistributionEnabled: true,
    targetGroupLabel: "detail"
  };

  assert.equal(groupConcurrencyLimit({ ...base, groupLabel: "detail", finishedGroupCount: 0 }), 3);
  assert.equal(groupConcurrencyLimit({ ...base, groupLabel: "detail", finishedGroupCount: 1 }), 6);
  assert.equal(groupConcurrencyLimit({ ...base, groupLabel: "detail", finishedGroupCount: 2 }), 9);
  assert.equal(groupConcurrencyLimit({ ...base, groupLabel: "ttc-ldt", finishedGroupCount: 2 }), 3);
});

test("builds contractor-result payload from filtered search fields", () => {
  assert.deepEqual(
    buildContractorResultPayload({
      id: "id-1",
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidForm: "CGTTRG",
      ignored: "value"
    }),
    {
      id: "id-1",
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidForm: "CGTTRG"
    }
  );
});
