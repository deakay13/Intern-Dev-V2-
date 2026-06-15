import { buildContractPoExtractedRow } from "../scan/contractPoExtractMapper.js";

export function mapContractPoRawRowsToCleanRows(rawRows) {
  if (!Array.isArray(rawRows)) {
    throw new Error("Contract PO raw rows must be an array.");
  }

  return rawRows.map((row) => {
    if (row?.failed) {
      return {
        contractId: row?.contractId ?? row?.listContract?.id ?? null,
        notifyNo: row?.notifyNo ?? null,
        sourceNotifyNo: row?.sourceNotifyNo ?? row?.notifyNo ?? null,
        sourceRecords: row?.sourceRecords ?? [],
        listContract: row?.listContract ?? null,
        filePath: row?.filePath ?? null,
        skipped: Boolean(row?.skipped),
        bytes: row?.bytes ?? 0,
        failed: true,
        error: row?.error ?? null,
        detail: null
      };
    }

    return buildContractPoExtractedRow({
      detail: row?.detail ?? {},
      listEntry: row,
      filePath: row?.filePath ?? null,
      fallbackContractId: row?.contractId ?? row?.listContract?.id ?? null,
      skipped: Boolean(row?.skipped),
      bytes: row?.bytes ?? 0
    });
  });
}
