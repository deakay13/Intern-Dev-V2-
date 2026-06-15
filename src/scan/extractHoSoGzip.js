import fs from "fs/promises";
import { basename, join } from "path";
import { fileURLToPath } from "url";
import { OUTPUT_PATHS } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import {
  buildContractPoExtractedRow,
  normalizeContractPoListRows
} from "./contractPoExtractMapper.js";
import { createNdjsonWriter, decodeResponse, readRecordsFile, writeJson, writeNdjson } from "./gzipSupport.js";
import { normalizeContractPoSourceRecords } from "./fetchHoSoGzip.js";

const LIST_RAW_FILE = join(OUTPUT_PATHS.contractPoListRawDir, "contract-po-list.raw.ndjson");
const LIST_CLEAN_FILE = join(OUTPUT_PATHS.contractPoListCleanDir, "contract-po-list.clean.ndjson");
const DETAIL_RAW_FILE = join(OUTPUT_PATHS.contractPoDetailRawDir, "contract-po-detail.raw.ndjson");
const DETAIL_CLEAN_FILE = join(OUTPUT_PATHS.contractPoDetailCleanDir, "contract-po-detail.clean.ndjson");
const DETAIL_EXTRACT_MANIFEST_FILE = join(OUTPUT_PATHS.contractPoDir, "extract-manifest.json");
const SOURCE_FILTERED_FILE = OUTPUT_PATHS.filteredOutputFile;

function contractIdFromGzipName(fileName) {
  return basename(fileName, ".gz");
}

function notifyNoFromGzipName(fileName) {
  return basename(fileName, ".gz");
}

function collectContracts(listRows) {
  const contractsById = new Map();
  for (const row of listRows) {
    for (const contract of row?.contracts ?? []) {
      if (!contract?.id) {
        continue;
      }
      contractsById.set(String(contract.id), {
        notifyNo: contract.notifyNo ?? row.notifyNo ?? null,
        sourceNotifyNo: row.notifyNo ?? null,
        sourceRecords: row.sourceRecords ?? [],
        listContract: contract
      });
    }
  }
  return contractsById;
}

async function readGzipJson(filePath) {
  const buffer = await fs.readFile(filePath);
  return JSON.parse(decodeResponse(buffer, "gzip").toString("utf-8"));
}

async function listContractListGzipFiles() {
  try {
    const files = await fs.readdir(OUTPUT_PATHS.contractPoListGzipDir);
    return files
      .filter((file) => file.toLowerCase().endsWith(".gz"))
      .sort();
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function listDetailGzipFiles() {
  try {
    const files = await fs.readdir(OUTPUT_PATHS.contractPoDetailGzipDir);
    return files
      .filter((file) => file.toLowerCase().endsWith(".gz"))
      .sort();
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function readSourceRecordsByNotifyNo() {
  let records = [];
  try {
    records = normalizeContractPoSourceRecords(await readRecordsFile(SOURCE_FILTERED_FILE));
  } catch {
    records = [];
  }

  const byNotifyNo = new Map();
  for (const record of records) {
    if (!record?.notifyNo) {
      continue;
    }
    const rows = byNotifyNo.get(record.notifyNo) ?? [];
    rows.push(record);
    byNotifyNo.set(record.notifyNo, rows);
  }
  return byNotifyNo;
}

async function rebuildListRowsFromGzip() {
  const files = await listContractListGzipFiles();
  if (files.length === 0) {
    return null;
  }

  const sourceRecordsByNotifyNo = await readSourceRecordsByNotifyNo();
  const rows = [];
  for (const fileName of files) {
    const notifyNo = notifyNoFromGzipName(fileName);
    const filePath = join(OUTPUT_PATHS.contractPoListGzipDir, fileName);
    const contracts = await readGzipJson(filePath);
    rows.push({
      notifyNo,
      sourceRecords: sourceRecordsByNotifyNo.get(notifyNo) ?? [],
      filePath,
      skipped: true,
      contracts: Array.isArray(contracts) ? contracts : []
    });
  }
  return rows;
}

export async function extractContractPoGzip() {
  const logger = await createJobLogFile("contract-po-extract-offline", FLOW_LOG_CONTEXTS.contractPoExtract);
  const startedAt = logger.startedAt;
  let rawWriter;
  let cleanWriter;

  await logger.info("contract po offline extract started", {
    sourceFile: SOURCE_FILTERED_FILE,
    listRawFile: LIST_RAW_FILE,
    listCleanFile: LIST_CLEAN_FILE,
    detailGzipDir: OUTPUT_PATHS.contractPoDetailGzipDir,
    detailRawFile: DETAIL_RAW_FILE,
    detailCleanFile: DETAIL_CLEAN_FILE
  });

  try {
    let sourceListRows = await rebuildListRowsFromGzip();
    if (!sourceListRows) {
      try {
          sourceListRows = await readRecordsFile(LIST_RAW_FILE);
      } catch {
        try {
          sourceListRows = await readRecordsFile(LIST_CLEAN_FILE);
        } catch {
          throw new Error(`Missing Contract PO list raw/clean records. Run scan:gzip:hoso first or keep gzip files in ${OUTPUT_PATHS.contractPoListGzipDir}.`);
        }
      }
    }
    const listRows = normalizeContractPoListRows(sourceListRows);
    await writeNdjson(LIST_RAW_FILE, sourceListRows);
    await writeNdjson(LIST_CLEAN_FILE, listRows);
    const contractsById = collectContracts(listRows);
    const gzipFiles = await listDetailGzipFiles();
    const availableIds = new Set(gzipFiles.map(contractIdFromGzipName));

    await fs.mkdir(OUTPUT_PATHS.contractPoDetailRawDir, { recursive: true });
    await fs.mkdir(OUTPUT_PATHS.contractPoDetailCleanDir, { recursive: true });
    await fs.rm(`${DETAIL_RAW_FILE}.tmp`, { force: true });
    await fs.rm(`${DETAIL_CLEAN_FILE}.tmp`, { force: true });
    rawWriter = await createNdjsonWriter(DETAIL_RAW_FILE);
    cleanWriter = await createNdjsonWriter(DETAIL_CLEAN_FILE);

    let failed = 0;
    const failedFiles = [];
    for (const fileName of gzipFiles) {
      try {
        const detail = await readGzipJson(join(OUTPUT_PATHS.contractPoDetailGzipDir, fileName));
        const contractId = detail?.contract?.id ?? contractIdFromGzipName(fileName);
        const listEntry = contractsById.get(String(contractId));
        const filePath = join(OUTPUT_PATHS.contractPoDetailGzipDir, fileName);
        await rawWriter.append({
          ...(listEntry ?? {}),
          filePath,
          skipped: true,
          bytes: 0,
          detail
        });
        await cleanWriter.append(buildContractPoExtractedRow({
          detail,
          listEntry,
          filePath,
          fallbackContractId: contractId,
          skipped: true,
          bytes: 0
        }));
      } catch (error) {
        failed += 1;
        failedFiles.push({ fileName, error: error.message });
        await logger.warn("contract po detail gzip skipped", { fileName, error: error.message });
      }
    }

    const rawOutput = await rawWriter.finish();
    const cleanOutput = await cleanWriter.finish();
    const missingIds = [...contractsById.keys()].filter((id) => !availableIds.has(id));
    const summary = {
      logFile: logger.filePath,
      listCleanFile: LIST_CLEAN_FILE,
      rawOutputFile: DETAIL_RAW_FILE,
      cleanOutputFile: DETAIL_CLEAN_FILE,
      contractsExpected: contractsById.size,
      detailGzipAvailable: gzipFiles.length,
      detailRawRowsExtracted: rawOutput.rows,
      detailCleanRowsExtracted: cleanOutput.rows,
      missingDetailCount: missingIds.length,
      failed,
      failedFiles: failedFiles.slice(0, 20),
      missingIdsSample: missingIds.slice(0, 50),
      speed: durationSummary(startedAt)
    };

    await writeJson(DETAIL_EXTRACT_MANIFEST_FILE, summary);
    await logger.info("contract po offline extract finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    if (rawWriter) {
      await rawWriter.abort();
    }
    if (cleanWriter) {
      await cleanWriter.abort();
    }
    const speed = durationSummary(startedAt);
    await logger.error("contract po offline extract failed", { ...speed, error: errorSummary(error) });
    await writeJobResult(logger, "failed", { ...speed, error: errorSummary(error) });
    throw error;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  extractContractPoGzip()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      console.error(`Contract PO offline extract failed: ${error.message}`);
      process.exitCode = 1;
    });
}
