import fs from "fs/promises";
import { basename, join } from "path";
import { OUTPUT_PATHS } from "../config/appConfig.js";

const LEGACY_CHUNK_FILE_PATTERN = /^chunk-(\d+)\.json$/;

function hasFlag(name) {
  return process.argv.includes(name);
}

async function listLegacyChunkFiles(chunkDir) {
  const entries = await fs.readdir(chunkDir, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  });

  return entries
    .filter((entry) => entry.isFile() && LEGACY_CHUNK_FILE_PATTERN.test(entry.name))
    .map((entry) => {
      const [, ordinal] = entry.name.match(LEGACY_CHUNK_FILE_PATTERN);
      return {
        filePath: join(chunkDir, entry.name),
        ordinal: Number.parseInt(ordinal, 10)
      };
    })
    .sort((left, right) => left.ordinal - right.ordinal);
}

function normalizeChunkRow(rawChunk, fallbackIndex) {
  return {
    chunkIndex: Number.isInteger(rawChunk?.chunkIndex) ? rawChunk.chunkIndex : fallbackIndex,
    startIndex: Number.isInteger(rawChunk?.startIndex) ? rawChunk.startIndex : null,
    endIndex: Number.isInteger(rawChunk?.endIndex) ? rawChunk.endIndex : null,
    totalFiles: Number.isInteger(rawChunk?.totalFiles)
      ? rawChunk.totalFiles
      : Array.isArray(rawChunk?.files)
        ? rawChunk.files.length
        : 0,
    files: Array.isArray(rawChunk?.files) ? rawChunk.files : []
  };
}

export async function consolidateHsmtFileChunks({
  chunkDir = OUTPUT_PATHS.hsmtFileChunkDir,
  outputFile = OUTPUT_PATHS.hsmtFileChunkOutputFile,
  deleteLegacyFiles = true,
  dryRun = false
} = {}) {
  const legacyFiles = await listLegacyChunkFiles(chunkDir);
  if (legacyFiles.length === 0) {
    return {
      dryRun,
      chunkDir,
      outputFile,
      legacyFileCount: 0,
      outputRows: 0,
      deletedLegacyFileCount: 0,
      skipped: true
    };
  }

  const rows = [];
  for (const [index, chunkFile] of legacyFiles.entries()) {
    const rawChunk = JSON.parse(await fs.readFile(chunkFile.filePath, "utf8"));
    rows.push(normalizeChunkRow(rawChunk, index));
  }

  if (!dryRun) {
    await fs.mkdir(chunkDir, { recursive: true });
    const tempOutputFile = `${outputFile}.tmp`;
    await fs.writeFile(tempOutputFile, rows.map((row) => `${JSON.stringify(row)}\n`).join(""), "utf8");
    await fs.rename(tempOutputFile, outputFile);

    if (deleteLegacyFiles) {
      for (const chunkFile of legacyFiles) {
        await fs.rm(chunkFile.filePath, { force: true });
      }
    }
  }

  return {
    dryRun,
    chunkDir,
    outputFile,
    legacyFileCount: legacyFiles.length,
    outputRows: rows.length,
    deletedLegacyFileCount: dryRun || !deleteLegacyFiles ? 0 : legacyFiles.length,
    skipped: false
  };
}

export async function runConsolidateHsmtFileChunksCommand() {
  const dryRun = hasFlag("--dry-run");
  const summary = await consolidateHsmtFileChunks({ dryRun });
  const action = summary.skipped
    ? "skipped"
    : `legacyFiles=${summary.legacyFileCount} outputRows=${summary.outputRows} deletedLegacyFiles=${summary.deletedLegacyFileCount}`;
  console.log(`[HsmtFileChunks] ${action} dryRun=${dryRun} output=${basename(summary.outputFile)}`);
  return summary;
}

if (process.argv[1]?.endsWith("consolidateHsmtFileChunks.js")) {
  runConsolidateHsmtFileChunksCommand().catch((error) => {
    console.error(`HSMT file chunk consolidation failed: ${error.message}`);
    process.exitCode = 1;
  });
}
