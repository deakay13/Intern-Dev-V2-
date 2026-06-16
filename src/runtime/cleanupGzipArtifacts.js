import fs from "fs/promises";
import { join } from "path";
import { DATA_CLEANUP_CONFIG, OUTPUT_PATHS } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import { createTerminalProgress } from "../logging/terminalProgress.js";

const DEFAULT_GZIP_DIRS = [
  OUTPUT_PATHS.gzipDir,
  OUTPUT_PATHS.detailGzipDir,
  OUTPUT_PATHS.contractorResultGzipDir,
  OUTPUT_PATHS.contractPoSearchGzipDir,
  OUTPUT_PATHS.contractPoListSourceGzipDir,
  OUTPUT_PATHS.contractPoListGzipDir,
  OUTPUT_PATHS.contractPoDetailGzipDir,
  OUTPUT_PATHS.hsmtGzipDir
];

function hasFlag(name) {
  return process.argv.includes(name);
}

async function listGzipFiles(rootDir) {
  const entries = await fs.readdir(rootDir, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(rootDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listGzipFiles(fullPath));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".gz")) {
      files.push(fullPath);
    }
  }
  return files;
}

export async function cleanupGzipFiles({
  gzipDirs = DEFAULT_GZIP_DIRS,
  dryRun = DATA_CLEANUP_CONFIG.gzip.dryRun
} = {}) {
  const uniqueDirs = [...new Set(gzipDirs)];
  const deletedFiles = [];
  const scannedFiles = [];

  for (const dir of uniqueDirs) {
    const files = await listGzipFiles(dir);
    scannedFiles.push(...files);
    for (const filePath of files) {
      deletedFiles.push(filePath);
      if (!dryRun) {
        await fs.rm(filePath, { force: true });
      }
    }
  }

  return {
    dryRun,
    gzipDirs: uniqueDirs,
    scannedFileCount: scannedFiles.length,
    deletedFileCount: deletedFiles.length,
    deletedFiles
  };
}

export async function runGzipCleanupCommand() {
  const logger = await createJobLogFile("gzip-cleanup", FLOW_LOG_CONTEXTS.gzipCleanup);
  const progress = createTerminalProgress("[GzipCleanup]");
  const dryRun = hasFlag("--dry-run") || DATA_CLEANUP_CONFIG.gzip.dryRun;

  if (!DATA_CLEANUP_CONFIG.gzip.enabled) {
    const summary = { skipped: true, reason: "DATA_CLEANUP_GZIP_ENABLED=false", dryRun };
    progress.finish("disabled DATA_CLEANUP_GZIP_ENABLED=false");
    await writeJobResult(logger, "success", summary);
    return summary;
  }

  try {
    progress.update(`dryRun=${dryRun}`);
    await logger.info("gzip cleanup started", { dryRun });
    const summary = await cleanupGzipFiles({ dryRun });
    progress.finish(`deletedGzip=${summary.deletedFileCount} dryRun=${dryRun}`);
    await logger.info("gzip cleanup finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    progress.finish(`failed ${error.message}`);
    await logger.error("gzip cleanup failed", { error: errorSummary(error) });
    await writeJobResult(logger, "failed", { error: errorSummary(error) });
    throw error;
  }
}

if (process.argv[1]?.endsWith("cleanupGzipArtifacts.js")) {
  runGzipCleanupCommand().catch((error) => {
    console.error(`Gzip cleanup failed: ${error.message}`);
    process.exitCode = 1;
  });
}
