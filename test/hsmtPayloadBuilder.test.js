import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildHsmtPayload,
  buildHsmtRequests,
  getEnabledHsmtEndpointGroups,
  getHsmtEndpointGroupByLabel,
  normalizeHsmtSourceRecords,
  pickHsmtSourceFields
} from "../src/scan/hsmtPayloadBuilder.js";

test("maps HSMT groups to the two expected endpoints", () => {
  assert.equal(getHsmtEndpointGroupByLabel("detail").endpointKey, "tbmcgtt");
  assert.equal(getHsmtEndpointGroupByLabel("ttc-ldt").endpointKey, "tbmt");
  assert.equal(getHsmtEndpointGroupByLabel("ttc-vk-adb").endpointKey, "tbmt");

  assert.deepEqual(
    getEnabledHsmtEndpointGroups(["detail", "ttc-vk-adb"]).map((group) => group.label),
    ["detail", "ttc-vk-adb"]
  );
});

test("builds HSMT payload from notifyNo and available QueryParamByIdRequest fields", () => {
  assert.deepEqual(buildHsmtPayload({
    notifyNo: "IB2600229855",
    notifyId: "notify-id",
    id: "record-id",
    notifyType: "TBMT",
    notifyVersion: "01",
    isMultiLot: 0,
    bidNo: "BP2600147348",
    processApply: "LDT"
  }), {
    id: "record-id",
    notifyId: "notify-id",
    notifyNo: "IB2600229855",
    type: "TBMT",
    packType: null,
    version: "01",
    viewType: null,
    isMultiLot: 0,
    bidNo: "BP2600147348",
    processApply: "LDT"
  });
});

test("keeps compact HSMT source fields", () => {
  assert.deepEqual(pickHsmtSourceFields({
    id: "record-id",
    notifyId: "notify-id",
    notifyNo: "IB2600229855",
    bidForm: "CHCT",
    bidName: ["Goi thau"],
    investorName: "Chu dau tu",
    oversized: "drop"
  }), {
    id: "record-id",
    notifyId: "notify-id",
    notifyNo: "IB2600229855",
    bidForm: "CHCT",
    bidName: ["Goi thau"],
    investorName: "Chu dau tu"
  });
});

test("normalizes HSMT source records by notifyNo", () => {
  assert.deepEqual(normalizeHsmtSourceRecords([
    { notifyNo: "IB001", bidForm: "KHAC" },
    { id: "missing-notify" }
  ], "ttc-vk-adb"), [{
    groupLabel: "ttc-vk-adb",
    notifyNo: "IB001",
    bidForm: "KHAC"
  }]);
});

test("dedupes HSMT requests by notifyNo and tracks missing keys", () => {
  const group = getHsmtEndpointGroupByLabel("ttc-ldt");
  const result = buildHsmtRequests([
    { notifyNo: "IB001", bidForm: "CGTT" },
    { notifyNo: "IB001", bidForm: "CGTT" },
    { notifyNo: "IB002", bidForm: "CHCT" },
    { id: "missing-notify" }
  ], group);

  assert.equal(result.inputRows, 4);
  assert.equal(result.uniqueNotifyNos, 2);
  assert.equal(result.missingNotifyNo.length, 1);
  assert.deepEqual(result.requests.map((request) => ({
    groupLabel: request.groupLabel,
    endpointKey: request.endpointKey,
    endpointOutput: request.endpointOutput,
    notifyNo: request.notifyNo,
    payload: request.payload
  })), [
    {
      groupLabel: "ttc-ldt",
      endpointKey: "tbmt",
      endpointOutput: "tbmt-hsmt",
      notifyNo: "IB001",
      payload: {
        id: null,
        notifyId: null,
        notifyNo: "IB001",
        type: "CGTT",
        packType: null,
        version: null,
        viewType: null,
        isMultiLot: null,
        bidNo: null,
        processApply: null
      }
    },
    {
      groupLabel: "ttc-ldt",
      endpointKey: "tbmt",
      endpointOutput: "tbmt-hsmt",
      notifyNo: "IB002",
      payload: {
        id: null,
        notifyId: null,
        notifyNo: "IB002",
        type: "CHCT",
        packType: null,
        version: null,
        viewType: null,
        isMultiLot: null,
        bidNo: null,
        processApply: null
      }
    }
  ]);
});
