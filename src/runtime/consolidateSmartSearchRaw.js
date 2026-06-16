import fs from "fs/promises";
import { basename, join } from "path";
import { OUTPUT_PATHS } from "../config/appConfig.js";

const LEGACY_PAGE_FILE_PATTERN = /^page-(\d+)\.ndjson$/;

function hasFlag(name) {
  return process.argv.includes(name);
}

async function listLegacyPageFiles(rawDir) {
  const entries = await fs.readdir(rawDir, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  });

  return entries
    .filter((entry) => entry.isFile() && LEGACY_PAGE_FILE_PATTERN.test(entry.name))
    .map((entry) => {
      const [, pageNumber] = entry.name.match(LEGACY_PAGE_FILE_PATTERN);
      return {
        filePath: join(rawDir, entry.name),
        pageNumber: Number.parseInt(pageNumber, 10)
      };
    })
    .sort((left, right) => left.pageNumber - right.pageNumber);
}

function toConsolidatedRow(line, fallbackPageNumber) {
  const parsed = JSON.parse(line);
  if (Number.isInteger(parsed?.pageNumber) && parsed.response !== undefined) {
    return parsed;
  }
  return {
    pageNumber: fallbackPageNumber,
    response: parsed
  };
}

async function readLegacyPageRows(filePath, pageNumber) {
  const content = await fs.readFile(filePath, "utf8");
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => toConsolidatedRow(line, pageNumber));
}

export async function consolidateSmartSearchRawPages({
  rawDir = OUTPUT_PATHS.smartSearchRawDir,
  outputFile = OUTPUT_PATHS.smartSearchRawOutputFile,
  deleteLegacyFiles = true,
  dryRun = false
} = {}) {
  const legacyFiles = await listLegacyPageFiles(rawDir);
  if (legacyFiles.length === 0) {
    return {
      dryRun,
      rawDir,
      outputFile,
      legacyFileCount: 0,
      outputRows: 0,
      deletedLegacyFileCount: 0,
      skipped: true
    };
  }

  let outputRows = 0;
  const lines = [];
  for (const pageFile of legacyFiles) {
    const rows = await readLegacyPageRows(pageFile.filePath, pageFile.pageNumber);
    for (const row of rows) {
      lines.push(`${JSON.stringify(row)}\n`);
      outputRows += 1;
    }
  }

  if (!dryRun) {
    await fs.mkdir(rawDir, { recursive: true });
    const tempOutputFile = `${outputFile}.tmp`;
    await fs.writeFile(tempOutputFile, lines.join(""), "utf8");
    await fs.rename(tempOutputFile, outputFile);

    if (deleteLegacyFiles) {
      for (const pageFile of legacyFiles) {
        await fs.rm(pageFile.filePath, { force: true });
      }
    }
  }

  return {
    dryRun,
    rawDir,
    outputFile,
    legacyFileCount: legacyFiles.length,
    outputRows,
    deletedLegacyFileCount: dryRun || !deleteLegacyFiles ? 0 : legacyFiles.length,
    skipped: false
  };
}

export async function runConsolidateSmartSearchRawCommand() {
  const dryRun = hasFlag("--dry-run");
  const summary = await consolidateSmartSearchRawPages({ dryRun });
  const action = summary.skipped
    ? "skipped"
    : `legacyFiles=${summary.legacyFileCount} outputRows=${summary.outputRows} deletedLegacyFiles=${summary.deletedLegacyFileCount}`;
  console.log(`[SmartSearchRaw] ${action} dryRun=${dryRun} output=${basename(summary.outputFile)}`);
  return summary;
}

if (process.argv[1]?.endsWith("consolidateSmartSearchRaw.js")) {
  runConsolidateSmartSearchRawCommand().catch((error) => {
    console.error(`Smart-search raw consolidation failed: ${error.message}`);
    process.exitCode = 1;
  });
}
