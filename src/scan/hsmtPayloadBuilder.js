import { join } from "path";
import { OUTPUT_PATHS } from "../config/appConfig.js";

export const HSMT_ENDPOINT_GROUPS = {
  detail: {
    label: "detail",
    endpointKey: "tbmcgtt",
    endpointOutput: "tbmcgtt-hsmt",
    sourceFile: join(OUTPUT_PATHS.byBidFormDir, "detail.ndjson")
  },
  ttcLdt: {
    label: "ttc-ldt",
    endpointKey: "tbmt",
    endpointOutput: "tbmt-hsmt",
    sourceFile: join(OUTPUT_PATHS.byBidFormDir, "ttc-ldt.ndjson")
  },
  ttcVkAdb: {
    label: "ttc-vk-adb",
    endpointKey: "tbmt",
    endpointOutput: "tbmt-hsmt",
    sourceFile: join(OUTPUT_PATHS.byBidFormDir, "ttc-vk-adb.ndjson")
  }
};

const GROUP_BY_LABEL = new Map(
  Object.values(HSMT_ENDPOINT_GROUPS).map((group) => [group.label, group])
);

const HSMT_SOURCE_FIELDS = [
  "id",
  "notifyId",
  "notifyNo",
  "notifyVersion",
  "notifyType",
  "bidNo",
  "bidForm",
  "bidMode",
  "bidName",
  "investField",
  "investorCode",
  "investorName",
  "isDomestic",
  "isInternet",
  "isMultiLot",
  "originalPublicDate",
  "planNo",
  "planType",
  "processApply",
  "procuringEntityCode",
  "procuringEntityName",
  "status",
  "statusForNotify",
  "type",
  "packType",
  "version",
  "viewType"
];

export function getHsmtEndpointGroupByLabel(label) {
  return GROUP_BY_LABEL.get(String(label ?? "").trim()) ?? null;
}

export function getEnabledHsmtEndpointGroups(enabledLabels = []) {
  const enabled = new Set(enabledLabels.map((label) => String(label).trim()).filter(Boolean));
  return Object.values(HSMT_ENDPOINT_GROUPS).filter((group) => enabled.has(group.label));
}

export function buildHsmtPayload(record) {
  const version = record?.version ??
    record?.notifyVersion ??
    record?.getVersionDTOS?.[0]?.version ??
    record?.versionDTOS?.[0]?.version ??
    null;

  return {
    id: record?.id ?? record?.notifyId ?? null,
    notifyId: record?.notifyId ?? record?.id ?? null,
    notifyNo: record?.notifyNo ?? null,
    type: record?.type ?? record?.notifyType ?? record?.bidForm ?? null,
    packType: record?.packType ?? null,
    version,
    viewType: record?.viewType ?? null,
    isMultiLot: record?.isMultiLot ?? record?.bidoBidStatusDTO?.isMultiLot ?? null,
    bidNo: record?.bidNo ?? null,
    processApply: record?.processApply ?? null
  };
}

export function pickHsmtSourceFields(record) {
  return Object.fromEntries(
    HSMT_SOURCE_FIELDS
      .filter((field) => Object.prototype.hasOwnProperty.call(record ?? {}, field))
      .map((field) => [field, record[field]])
  );
}

export function normalizeHsmtSourceRecords(records = [], groupLabel = "") {
  if (!Array.isArray(records)) {
    return [];
  }

  return records
    .map((record) => ({
      groupLabel,
      ...pickHsmtSourceFields(record)
    }))
    .filter((record) => Boolean(record.notifyNo));
}

export function buildHsmtRequests(records = [], group) {
  const seenNotifyNos = new Set();
  const requests = [];
  const missingNotifyNo = [];

  for (const record of Array.isArray(records) ? records : []) {
    if (!record?.notifyNo) {
      missingNotifyNo.push({
        groupLabel: group.label,
        sourceRecord: pickHsmtSourceFields(record)
      });
      continue;
    }

    const notifyNo = String(record.notifyNo);
    if (seenNotifyNos.has(notifyNo)) {
      continue;
    }

    seenNotifyNos.add(notifyNo);
    requests.push({
      groupLabel: group.label,
      endpointKey: group.endpointKey,
      endpointOutput: group.endpointOutput,
      notifyNo,
      payload: buildHsmtPayload(record),
      sourceRecord: {
        groupLabel: group.label,
        ...pickHsmtSourceFields(record)
      }
    });
  }

  return {
    requests,
    missingNotifyNo,
    inputRows: Array.isArray(records) ? records.length : 0,
    uniqueNotifyNos: requests.length
  };
}
