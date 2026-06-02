import { createHash } from "crypto";

function trimNullable(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const normalized = String(value).trim();
  return normalized === "" ? null : normalized;
}

function recordKeyFromMetadata(metadata, sourceGroup, index) {
  return (
    trimNullable(metadata?.id) ||
    trimNullable(metadata?.notifyId) ||
    trimNullable(metadata?.notifyNo) ||
    `${sourceGroup}:${index + 1}`
  );
}

export function mapDetailImportRow({ runId, group, metadata, detail, index }) {
  if (!runId) {
    throw new Error("runId is required for detail import rows.");
  }
  if (!group?.label) {
    throw new Error("group.label is required for detail import rows.");
  }

  const payloadJson = JSON.stringify(detail ?? null);
  const payloadHash = createHash("sha256").update(payloadJson).digest("hex");

  return {
    runId,
    recordKey: recordKeyFromMetadata(metadata, group.label, index),
    sourceGroup: group.label,
    bidForm: trimNullable(metadata?.bidForm),
    id: trimNullable(metadata?.id),
    notifyId: trimNullable(metadata?.notifyId),
    notifyNo: trimNullable(metadata?.notifyNo),
    payloadHash,
    payloadJson
  };
}
