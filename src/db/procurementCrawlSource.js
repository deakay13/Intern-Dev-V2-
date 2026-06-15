import { join } from "path";
import { OUTPUT_PATHS } from "../config/appConfig.js";
import { readRecordsFile } from "../scan/gzipSupport.js";
import { mapProcurementCrawlGroupToTables } from "./procurementDbMapper.js";

export const PROCUREMENT_CRAWL_GROUPS = ["ttc-ldt", "ttc-vk-adb", "detail"];
export const DEFAULT_PROCUREMENT_GROUP = "ttc-vk-adb";

async function readOptionalRecordsFile(filePath) {
  try {
    const rows = await readRecordsFile(filePath);
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export function assertValidProcurementGroup(groupKey) {
  if (!PROCUREMENT_CRAWL_GROUPS.includes(groupKey)) {
    throw new Error(`Unsupported procurement group: ${groupKey}. Use one of ${PROCUREMENT_CRAWL_GROUPS.join(", ")} or all.`);
  }
}

export function resolveProcurementGroups(groupArg = DEFAULT_PROCUREMENT_GROUP) {
  if (!groupArg || groupArg === DEFAULT_PROCUREMENT_GROUP) {
    return [DEFAULT_PROCUREMENT_GROUP];
  }
  if (groupArg === "all") {
    return PROCUREMENT_CRAWL_GROUPS;
  }
  assertValidProcurementGroup(groupArg);
  return [groupArg];
}

export async function readProcurementCrawlGroup(groupKey) {
  assertValidProcurementGroup(groupKey);

  const metadataPath = join(OUTPUT_PATHS.byBidFormDir, `${groupKey}.ndjson`);
  const detailPath = join(OUTPUT_PATHS.detailRawDir, `${groupKey}.ndjson`);
  const contractorResultPath = join(OUTPUT_PATHS.contractorResultRawDir, `${groupKey}.ndjson`);

  return {
    groupKey,
    metadataPath,
    detailPath,
    contractorResultPath,
    metadataRecords: await readRecordsFile(metadataPath),
    detailRecords: await readRecordsFile(detailPath),
    contractorResultRecords: await readOptionalRecordsFile(contractorResultPath)
  };
}

export async function mapProcurementCrawlGroup(groupKey) {
  const input = await readProcurementCrawlGroup(groupKey);
  const mapped = mapProcurementCrawlGroupToTables({
    sourceGroup: groupKey,
    metadataRecords: input.metadataRecords,
    detailRecords: input.detailRecords,
    contractorResultRecords: input.contractorResultRecords
  });

  return {
    input,
    mapped
  };
}
