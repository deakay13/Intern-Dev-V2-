export const CONTRACT_PO_EXTRACT_FIELDS = [
  "id",
  "notifyId",
  "notifyNo",
  "bidId",
  "bidNo",
  "bidName",
  "investField",
  "bidForm",
  "bidMode",
  "isDomestic",
  "isMultiLot",
  "projectName",
  "contractCode",
  "contractNo",
  "contractVersion",
  "contractName",
  "ctName",
  "contractSignDate",
  "contractType",
  "timeBidding",
  "timeBiddingUnit",
  "contractPeriodText",
  "contractEffectiveDate",
  "priceBefore",
  "vatPrice",
  "priceAfter",
  "ctPriceAfter",
  "status",
  "investorCode",
  "investorName",
  "contractorCode",
  "contractorName",
  "winningCode",
  "winningContractorName",
  "publicDate"
];

export function pickContractPoFields(record, fields = CONTRACT_PO_EXTRACT_FIELDS) {
  return Object.fromEntries(
    fields
      .filter((field) => Object.prototype.hasOwnProperty.call(record ?? {}, field))
      .map((field) => [field, record[field]])
  );
}

function pickSourceRecord(sourceRecords, contract) {
  const matched = (sourceRecords ?? []).find((record) =>
    (record?.contractCode && record.contractCode === contract?.contractCode) ||
    (record?.id && record.id === contract?.id)
  );
  return pickContractPoFields(matched ?? sourceRecords?.[0] ?? {});
}

export function buildContractPoExtractedRow({ detail, listEntry = {}, filePath, fallbackContractId, skipped = false, bytes = 0 }) {
  const contract = detail?.contract ?? detail ?? {};
  const contractId = contract?.id ?? listEntry?.listContract?.id ?? fallbackContractId ?? null;
  const sourceRecord = pickSourceRecord(listEntry?.sourceRecords, contract);

  return {
    contractId,
    notifyNo: contract?.notifyNo ?? listEntry?.notifyNo ?? null,
    sourceNotifyNo: listEntry?.sourceNotifyNo ?? listEntry?.notifyNo ?? null,
    sourceRecords: Object.keys(sourceRecord).length > 0 ? [sourceRecord] : [],
    listContract: pickContractPoFields(listEntry?.listContract ?? {}),
    filePath,
    skipped,
    bytes,
    detail: {
      contract: pickContractPoFields(contract)
    }
  };
}

export function normalizeContractPoListRows(rows = []) {
  return rows.map((row) => ({
    notifyNo: row?.notifyNo ?? null,
    sourceRecords: (row?.sourceRecords ?? []).map((record) => pickContractPoFields(record)),
    filePath: row?.filePath ?? null,
    skipped: Boolean(row?.skipped),
    ...(row?.failed ? { failed: true, error: row.error ?? null } : {}),
    contracts: (row?.contracts ?? []).map((contract) => pickContractPoFields(contract))
  }));
}
