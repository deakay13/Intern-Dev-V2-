import fs from "fs/promises";
import { basename, join } from "path";
import { fileURLToPath } from "url";
import { OUTPUT_PATHS } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import { createNdjsonWriter, decodeResponse, writeJson } from "./gzipSupport.js";
import { getHsmtEndpointGroupByLabel } from "./hsmtPayloadBuilder.js";

const GROUP_LABELS = ["detail", "ttc-ldt", "ttc-vk-adb"];
const ENDPOINT_OUTPUTS = ["tbmcgtt-hsmt", "tbmt-hsmt"];
const EXTRACT_MANIFEST_FILE = join(OUTPUT_PATHS.hsmtDir, "extract-manifest.json");
const EXTRACTED_DIR = join(OUTPUT_PATHS.hsmtDir, "extracted");

function notifyNoFromGzipName(fileName) {
  return basename(fileName, ".gz");
}

async function readGzipJson(filePath) {
  return JSON.parse(decodeResponse(await fs.readFile(filePath), "gzip").toString("utf-8"));
}

async function listGroupGzipFiles(groupLabel) {
  try {
    const dir = join(OUTPUT_PATHS.hsmtGzipDir, groupLabel);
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

function valueKind(value) {
  if (Array.isArray(value)) {
    return "array";
  }
  if (value === null) {
    return "null";
  }
  return typeof value;
}

function collectSchemaPaths(value, prefix = "$", paths = new Set()) {
  const kind = valueKind(value);
  paths.add(`${prefix}:${kind}`);

  if (Array.isArray(value)) {
    for (const item of value.slice(0, 20)) {
      collectSchemaPaths(item, `${prefix}[]`, paths);
    }
    return paths;
  }

  if (value && typeof value === "object") {
    for (const key of Object.keys(value).sort()) {
      collectSchemaPaths(value[key], `${prefix}.${key}`, paths);
    }
  }

  return paths;
}

function diffSortedSets(leftSet, rightSet) {
  return {
    onlyInLeft: [...leftSet].filter((value) => !rightSet.has(value)).sort(),
    onlyInRight: [...rightSet].filter((value) => !leftSet.has(value)).sort()
  };
}

export function compareHsmtGroupSchemas(groupSchemas, leftLabel = "detail", rightLabel = "ttc-ldt") {
  const left = groupSchemas[leftLabel];
  const right = groupSchemas[rightLabel];
  if (!left || !right) {
    return {
      leftLabel,
      rightLabel,
      comparable: false,
      sameSchema: false,
      reason: "missing-group"
    };
  }

  const leftPaths = new Set(left.schemaPaths);
  const rightPaths = new Set(right.schemaPaths);
  const diff = diffSortedSets(leftPaths, rightPaths);
  return {
    leftLabel,
    rightLabel,
    comparable: true,
    sameSchema: diff.onlyInLeft.length === 0 && diff.onlyInRight.length === 0,
    leftRows: left.rows,
    rightRows: right.rows,
    leftTopLevelKeys: left.topLevelKeys,
    rightTopLevelKeys: right.topLevelKeys,
    topLevelKeysSame: JSON.stringify(left.topLevelKeys) === JSON.stringify(right.topLevelKeys),
    schemaPathCounts: {
      [leftLabel]: left.schemaPaths.length,
      [rightLabel]: right.schemaPaths.length
    },
    diff: {
      onlyInLeftCount: diff.onlyInLeft.length,
      onlyInRightCount: diff.onlyInRight.length,
      onlyInLeftSample: diff.onlyInLeft.slice(0, 50),
      onlyInRightSample: diff.onlyInRight.slice(0, 50)
    }
  };
}

function createExtractedRow({ group, notifyNo, filePath, json }) {
  return {
    groupLabel: group.label,
    endpointKey: group.endpointKey,
    endpointOutput: group.endpointOutput,
    notifyNo,
    filePath,
    skipped: true,
    bytes: 0,
    hsmt: json
  };
}

async function prepareWriters() {
  await fs.mkdir(EXTRACTED_DIR, { recursive: true });
  await fs.mkdir(OUTPUT_PATHS.hsmtRawDir, { recursive: true });
  await fs.mkdir(OUTPUT_PATHS.hsmtCleanDir, { recursive: true });

  const groupWriters = new Map();
  for (const label of GROUP_LABELS) {
    groupWriters.set(label, await createNdjsonWriter(join(EXTRACTED_DIR, `${label}.ndjson`)));
  }

  const endpointWriters = new Map();
  for (const output of ENDPOINT_OUTPUTS) {
    endpointWriters.set(output, {
      raw: await createNdjsonWriter(join(OUTPUT_PATHS.hsmtRawDir, `${output}.raw.ndjson`)),
      clean: await createNdjsonWriter(join(OUTPUT_PATHS.hsmtCleanDir, `${output}.ndjson`))
    });
  }

  return { groupWriters, endpointWriters };
}

async function finishWriters(writers) {
  const groups = {};
  for (const [label, writer] of writers.groupWriters.entries()) {
    groups[label] = await writer.finish();
  }

  const endpoints = {};
  for (const [output, pair] of writers.endpointWriters.entries()) {
    endpoints[output] = {
      raw: await pair.raw.finish(),
      clean: await pair.clean.finish()
    };
  }

  return { groups, endpoints };
}

async function abortWriters(writers) {
  await Promise.all([
    ...[...writers.groupWriters.values()].map((writer) => writer.abort()),
    ...[...writers.endpointWriters.values()].flatMap((pair) => [pair.raw.abort(), pair.clean.abort()])
  ]);
}

export async function extractHsmtGzip() {
  const logger = await createJobLogFile("hsmt-extract-offline", FLOW_LOG_CONTEXTS.hsmtExtract);
  const startedAt = logger.startedAt;
  let writers;

  await logger.info("hsmt offline extract started", {
    gzipDir: OUTPUT_PATHS.hsmtGzipDir,
    extractedDir: EXTRACTED_DIR,
    rawDir: OUTPUT_PATHS.hsmtRawDir,
    cleanDir: OUTPUT_PATHS.hsmtCleanDir
  });

  try {
    writers = await prepareWriters();
    const groupSummaries = {};
    const groupSchemas = {};
    let failed = 0;
    const failedFiles = [];

    for (const groupLabel of GROUP_LABELS) {
      const group = getHsmtEndpointGroupByLabel(groupLabel);
      const files = await listGroupGzipFiles(groupLabel);
      const schemaPaths = new Set();
      const topLevelKeys = new Set();
      let rows = 0;
      let groupFailed = 0;

      for (const file of files) {
        try {
          const json = await readGzipJson(file.filePath);
          const row = createExtractedRow({
            group,
            notifyNo: notifyNoFromGzipName(file.fileName),
            filePath: file.filePath,
            json
          });
          await writers.groupWriters.get(groupLabel).append(row);
          await writers.endpointWriters.get(group.endpointOutput).raw.append(row);
          await writers.endpointWriters.get(group.endpointOutput).clean.append(row);
          rows += 1;

          collectSchemaPaths(json, "$", schemaPaths);
          for (const key of Object.keys(Array.isArray(json) ? json[0] ?? {} : json ?? {}).sort()) {
            topLevelKeys.add(key);
          }
        } catch (error) {
          failed += 1;
          groupFailed += 1;
          failedFiles.push({ groupLabel, fileName: file.fileName, error: error.message });
          await logger.warn("hsmt gzip skipped", {
            groupLabel,
            fileName: file.fileName,
            error: error.message
          });
        }
      }

      groupSummaries[groupLabel] = {
        endpointKey: group.endpointKey,
        endpointOutput: group.endpointOutput,
        gzipFiles: files.length,
        rows,
        failed: groupFailed
      };
      groupSchemas[groupLabel] = {
        rows,
        topLevelKeys: [...topLevelKeys].sort(),
        schemaPaths: [...schemaPaths].sort()
      };
    }

    const output = await finishWriters(writers);
    writers = null;
    const comparison = compareHsmtGroupSchemas(groupSchemas, "detail", "ttc-ldt");
    const summary = {
      logFile: logger.filePath,
      manifestFile: EXTRACT_MANIFEST_FILE,
      mode: "hsmt-offline-gzip-extract-and-schema-compare",
      paths: {
        gzipDir: OUTPUT_PATHS.hsmtGzipDir,
        extractedDir: EXTRACTED_DIR,
        rawDir: OUTPUT_PATHS.hsmtRawDir,
        cleanDir: OUTPUT_PATHS.hsmtCleanDir
      },
      groups: groupSummaries,
      comparison,
      output,
      failed,
      failedFiles: failedFiles.slice(0, 50),
      speed: durationSummary(startedAt)
    };

    await writeJson(EXTRACT_MANIFEST_FILE, summary);
    await logger.info("hsmt offline extract finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    if (writers) {
      await abortWriters(writers);
    }
    const speed = durationSummary(startedAt);
    await logger.error("hsmt offline extract failed", { ...speed, error: errorSummary(error) });
    await writeJobResult(logger, "failed", { ...speed, error: errorSummary(error) });
    throw error;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  extractHsmtGzip()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      console.error(`HSMT offline extract failed: ${error.message}`);
      process.exitCode = 1;
    });
}
