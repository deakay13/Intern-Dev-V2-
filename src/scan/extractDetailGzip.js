import fs from "fs/promises";
import { basename, join } from "path";
import { fileURLToPath } from "url";
import { OUTPUT_PATHS } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import { createNdjsonWriter, decodeResponse, writeJson } from "./gzipSupport.js";
import { DETAIL_API_GROUPS } from "./detailApiGroups.js";

const EXTRACTED_DIR = OUTPUT_PATHS.detailRawDir;

function notifyNoFromGzipName(fileName) {
  return basename(fileName, ".gz");
}

async function readGzipJson(filePath) {
  return JSON.parse(decodeResponse(await fs.readFile(filePath), "gzip").toString("utf-8"));
}

async function listGroupGzipFiles(groupLabel) {
  try {
    const dir = join(OUTPUT_PATHS.detailGzipDir, groupLabel);
    const files = await fs.readdir(dir);
    return files
      .filter((file) => file.toLowerCase().endsWith(".gz"))
      .sort()
      .map((fileName) => ({
        fileName,
        filePath: join(dir, fileName)
      }));
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export async function extractDetailGzip() {
  const logger = await createJobLogFile("detail-extract-offline", FLOW_LOG_CONTEXTS.detailGzip);
  const startedAt = logger.startedAt;
  const writers = new Map();

  await logger.info("detail offline extract started", {
    gzipDir: OUTPUT_PATHS.detailGzipDir,
    rawDir: OUTPUT_PATHS.detailRawDir
  });

  try {
    await fs.mkdir(EXTRACTED_DIR, { recursive: true });

    const groupSummaries = {};
    let failed = 0;
    const failedFiles = [];

    for (const [groupKey, group] of Object.entries(DETAIL_API_GROUPS)) {
      const groupLabel = group.label;
      const files = await listGroupGzipFiles(groupLabel);
      
      writers.set(groupLabel, await createNdjsonWriter(join(EXTRACTED_DIR, group.fileName)));
      const writer = writers.get(groupLabel);

      let rows = 0;
      let groupFailed = 0;

      for (const file of files) {
        try {
          const json = await readGzipJson(file.filePath);
          await writer.append(json);
          rows += 1;
        } catch (error) {
          failed += 1;
          groupFailed += 1;
          failedFiles.push({ groupLabel, fileName: file.fileName, error: error.message });
          await logger.warn("detail gzip skipped", {
            groupLabel,
            fileName: file.fileName,
            error: error.message
          });
        }
      }

      groupSummaries[groupLabel] = {
        gzipFiles: files.length,
        rows,
        failed: groupFailed
      };
    }

    const outputGroups = {};
    for (const [label, writer] of writers.entries()) {
      outputGroups[label] = await writer.finish();
    }
    writers.clear();

    const summary = {
      logFile: logger.filePath,
      mode: "detail-offline-gzip-extract",
      paths: {
        gzipDir: OUTPUT_PATHS.detailGzipDir,
        rawDir: OUTPUT_PATHS.detailRawDir
      },
      groups: groupSummaries,
      output: outputGroups,
      failed,
      failedFiles: failedFiles.slice(0, 50),
      speed: durationSummary(startedAt)
    };

    await logger.info("detail offline extract finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    for (const writer of writers.values()) {
      await writer.abort();
    }
    const speed = durationSummary(startedAt);
    await logger.error("detail offline extract failed", { ...speed, error: errorSummary(error) });
    await writeJobResult(logger, "failed", { ...speed, error: errorSummary(error) });
    throw error;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  extractDetailGzip()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      console.error(`Detail offline extract failed: ${error.message}`);
      process.exitCode = 1;
    });
}
