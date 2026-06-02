import fs from "fs/promises";
import { createWriteStream } from "fs";
import { once } from "events";
import { join } from "path";
import { fileURLToPath } from "url";
import { OUTPUT_PATHS, SCAN_CONFIG } from "../config/appConfig.js";
import { createJobLogFile, durationSummary } from "../logging/jobLogFile.js";
import { getEnabledDetailApiGroups } from "./detailApiGroups.js";
import { detailFileName } from "./fetchDetailGzip.js";
import { decodeResponse, readJsonFile, writeJson } from "./gzipSupport.js";

const BY_BIDFORM_DIR = OUTPUT_PATHS.byBidFormDir;
const DETAIL_GZIP_DIR = OUTPUT_PATHS.detailGzipDir;
const DETAIL_EXTRACT_DIR = OUTPUT_PATHS.detailExtractDir;
const DETAIL_EXTRACT_MANIFEST_FILE = join(DETAIL_EXTRACT_DIR, "manifest.json");
const DETAIL_EXTRACT_CHUNK_SIZE = SCAN_CONFIG.detailExtractChunkSize;

function detailGzipFilePath(group, record, index) {
  return join(DETAIL_GZIP_DIR, group.label, detailFileName(record, index));
}

async function writeStreamChunk(stream, chunk) {
  if (!stream.write(chunk)) {
    await once(stream, "drain");
  }
}

async function closeStream(stream) {
  stream.end();
  await once(stream, "finish");
}

async function readDetailJsonFromGzip(filePath) {
  const buffer = await fs.readFile(filePath);
  const decodedText = decodeResponse(buffer, "gzip").toString("utf-8");
  return JSON.parse(decodedText);
}

async function readDetailGroupInput(group) {
  const filePath = join(BY_BIDFORM_DIR, group.fileName);
  const records = await readJsonFile(filePath);
  if (!Array.isArray(records)) {
    throw new Error(`Detail group input ${filePath} must be a JSON array.`);
  }
  return records;
}

function issueFromError(record, index, gzipFile, error) {
  return {
    index,
    id: record?.id ?? null,
    notifyId: record?.notifyId ?? null,
    notifyNo: record?.notifyNo ?? null,
    bidForm: record?.bidForm ?? null,
    gzipFile,
    error: error.message
  };
}

export function chunkBounds(chunkIndex, chunkSize, totalRecords) {
  const startIndex = chunkIndex * chunkSize;
  return {
    startIndex,
    endIndex: Math.min(startIndex + chunkSize, totalRecords)
  };
}

export function jsonArrayItemChunk(row, hasRows) {
  return `${hasRows ? ",\n" : "\n"}${JSON.stringify(row, null, 2)}`;
}

async function extractDetailChunk({ group, records, chunkIndex, outputStream, state }) {
  const { startIndex, endIndex } = chunkBounds(chunkIndex, DETAIL_EXTRACT_CHUNK_SIZE, records.length);
  const missing = [];
  const invalid = [];
  let extracted = 0;

  for (let index = startIndex; index < endIndex; index += 1) {
    const record = records[index];
    const gzipFile = detailGzipFilePath(group, record, index);
    try {
      const row = await readDetailJsonFromGzip(gzipFile);
      await writeStreamChunk(outputStream, jsonArrayItemChunk(row, state.hasRows));
      state.hasRows = true;
      extracted += 1;
    } catch (error) {
      const issue = issueFromError(record, index, gzipFile, error);
      if (error.code === "ENOENT") {
        missing.push(issue);
      } else {
        invalid.push(issue);
      }
    }
  }

  return {
    chunk: chunkIndex + 1,
    from: startIndex + 1,
    to: endIndex,
    records: endIndex - startIndex,
    extracted,
    missing,
    invalid
  };
}

async function extractDetailGroup(group, logger) {
  const startedAt = new Date();
  const inputRecords = await readDetailGroupInput(group);
  const chunkCount = Math.ceil(inputRecords.length / DETAIL_EXTRACT_CHUNK_SIZE);
  const outputFile = join(DETAIL_EXTRACT_DIR, group.fileName);
  const tempFile = `${outputFile}.tmp`;
  const outputStream = createWriteStream(tempFile, { encoding: "utf-8" });
  const state = { hasRows: false };
  const chunkResults = [];
  const missing = [];
  const invalid = [];

  try {
    await writeStreamChunk(outputStream, "[");

    for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
      const chunkResult = await extractDetailChunk({
        group,
        records: inputRecords,
        chunkIndex,
        outputStream,
        state
      });
      chunkResults.push({
        chunk: chunkResult.chunk,
        from: chunkResult.from,
        to: chunkResult.to,
        records: chunkResult.records,
        extracted: chunkResult.extracted
      });
      missing.push(...chunkResult.missing);
      invalid.push(...chunkResult.invalid);

      await logger.info("detail extract chunk finished", {
        group: group.label,
        ...chunkResults.at(-1)
      });
    }

    await writeStreamChunk(outputStream, state.hasRows ? "\n]\n" : "]\n");
    await closeStream(outputStream);
  } catch (error) {
    outputStream.destroy();
    await fs.rm(tempFile, { force: true });
    throw error;
  }

  if (missing.length > 0 || invalid.length > 0) {
    await fs.rm(tempFile, { force: true });
    await logger.error("detail extract group failed", {
      group: group.label,
      records: inputRecords.length,
      extracted: chunkResults.reduce((sum, chunk) => sum + chunk.extracted, 0),
      missing: missing.length,
      invalid: invalid.length,
      firstMissing: missing[0] ?? null,
      firstInvalid: invalid[0] ?? null
    });
    throw new Error(`Cannot extract ${group.label}: missing=${missing.length}, invalid=${invalid.length}.`);
  }

  await fs.rename(tempFile, outputFile);
  const extracted = chunkResults.reduce((sum, chunk) => sum + chunk.extracted, 0);
  const speed = durationSummary(startedAt);
  const summary = {
    groupKey: group.groupKey,
    label: group.label,
    fileName: group.fileName,
    bidForms: group.bidForms,
    inputRecords: inputRecords.length,
    extracted,
    chunkSize: DETAIL_EXTRACT_CHUNK_SIZE,
    chunks: chunkCount,
    outputFile,
    speed,
    recordsPerSecond: speed.durationSeconds > 0
      ? Number((extracted / speed.durationSeconds).toFixed(3))
      : null
  };
  await logger.info("detail extract group finished", summary);
  return { summary, chunks: chunkResults };
}

export async function extractDetailGzip() {
  const logger = await createJobLogFile("detail-extract");
  const startedAt = logger.startedAt;
  const groups = getEnabledDetailApiGroups(SCAN_CONFIG.detailEnabledBidForms);
  const groupResults = [];

  await fs.rm(DETAIL_EXTRACT_DIR, { recursive: true, force: true });
  await fs.mkdir(DETAIL_EXTRACT_DIR, { recursive: true });

  await logger.info("detail extract job started", {
    inputDir: DETAIL_GZIP_DIR,
    outputDir: DETAIL_EXTRACT_DIR,
    chunkSize: DETAIL_EXTRACT_CHUNK_SIZE,
    mode: "stream-group-files",
    groups: groups.map((group) => ({
      groupKey: group.groupKey,
      label: group.label,
      fileName: group.fileName,
      bidForms: group.bidForms
    }))
  });

  for (const group of groups) {
    groupResults.push(await extractDetailGroup(group, logger));
  }

  const speed = durationSummary(startedAt);
  const totals = {
    groups: groupResults.length,
    records: groupResults.reduce((sum, groupResult) => sum + groupResult.summary.extracted, 0),
    recordsPerSecond: null
  };
  totals.recordsPerSecond = speed.durationSeconds > 0
    ? Number((totals.records / speed.durationSeconds).toFixed(3))
    : null;

  const manifest = {
    generatedAt: speed.finishedAt,
    mode: "stream-group-files",
    inputDir: DETAIL_GZIP_DIR,
    outputDir: DETAIL_EXTRACT_DIR,
    chunkSize: DETAIL_EXTRACT_CHUNK_SIZE,
    totals,
    groups: groupResults.map((groupResult) => ({
      ...groupResult.summary,
      speed: groupResult.summary.speed,
      chunks: groupResult.chunks
    }))
  };
  await writeJson(DETAIL_EXTRACT_MANIFEST_FILE, manifest);
  await logger.info("detail extract job finished", {
    ...speed,
    ...totals,
    manifestFile: DETAIL_EXTRACT_MANIFEST_FILE
  });

  return {
    logFile: logger.filePath,
    inputDir: DETAIL_GZIP_DIR,
    outputDir: DETAIL_EXTRACT_DIR,
    manifestFile: DETAIL_EXTRACT_MANIFEST_FILE,
    speed,
    totals,
    groupResults: manifest.groups
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const summary = await extractDetailGzip();
    console.log(JSON.stringify(summary, null, 2));
  } catch (error) {
    process.exitCode = 1;
    console.error(`Extract detail gzip failed: ${error.message}`);
  }
}
