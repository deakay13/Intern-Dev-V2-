import assert from "node:assert/strict";
import { normalize } from "node:path";
import { test } from "node:test";
import { MICROSERVICES_CONFIG, OUTPUT_PATHS, SCAN_CONFIG } from "../src/config/appConfig.js";

function endsWithPath(filePath, suffix) {
  return normalize(filePath).endsWith(normalize(suffix));
}

test("runtime output paths are grouped by pipeline step", () => {
  assert.equal(endsWithPath(OUTPUT_PATHS.runtimeTokenFile, "src/data/json/01-auth/runtime-token.json"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.gzipDir, "src/data/json/02-smart-search/gzip"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.smartSearchRawDir, "src/data/json/02-smart-search/raw"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.smartSearchRawOutputFile, "src/data/json/02-smart-search/raw/smart-search-pages.raw.ndjson"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.filteredOutputFile, "src/data/json/02-smart-search/clean/filtered.ndjson"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.byBidFormDir, "src/data/json/02-smart-search/clean/detail-input"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoSearchGzipDir, "src/data/json/02-smart-search/contract-search/gzip"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoSearchRawDir, "src/data/json/02-smart-search/contract-search/raw"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoSearchCleanDir, "src/data/json/02-smart-search/contract-search/clean"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoListSourceGzipDir, "src/data/json/02-smart-search/contract-list/gzip"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoListSourceRawDir, "src/data/json/02-smart-search/contract-list/raw"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoListSourceCleanDir, "src/data/json/02-smart-search/contract-list/clean"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.detailGzipDir, "src/data/json/03-detail/gzip"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.detailRawDir, "src/data/json/03-detail/raw"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractorResultGzipDir, "src/data/json/03-detail/contractor-result/gzip"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractorResultRawDir, "src/data/json/03-detail/contractor-result/raw"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoDir, "src/data/json/04-ho-so"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoListGzipDir, "src/data/json/04-ho-so/list/gzip"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoListRawDir, "src/data/json/04-ho-so/list/raw"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoListCleanDir, "src/data/json/04-ho-so/list/clean"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoDetailGzipDir, "src/data/json/04-ho-so/detail/gzip"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoDetailRawDir, "src/data/json/04-ho-so/detail/raw"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.contractPoDetailCleanDir, "src/data/json/04-ho-so/detail/clean"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtGzipDir, "src/data/json/05-hsmt/gzip"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtRawDir, "src/data/json/05-hsmt/raw"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtCleanDir, "src/data/json/05-hsmt/clean"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtExtractedDir, "src/data/json/05-hsmt/extracted"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtFileDir, "src/data/json/05-hsmt/files"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtFileDownloadDir, "src/data/json/05-hsmt/files/download"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtFileSelectionDir, "src/data/json/05-hsmt/files/selection"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtFileCacheDir, "src/data/json/05-hsmt/files/cache"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtFileSelectedSourceDir, "src/data/json/05-hsmt/files/selected-source"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtFileSelectedPdfDir, "src/data/json/05-hsmt/files/selected-pdf"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtFileTmpDir, "src/data/json/05-hsmt/files/tmp"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtFileChunkDir, "src/data/json/05-hsmt/files/chunks"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtFileChunkOutputFile, "src/data/json/05-hsmt/files/chunks/technical-requirement-file-chunks.ndjson"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtYcktOcrDir, "src/data/json/05-hsmt/ocr"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtYcktOcrPdfDir, "src/data/json/05-hsmt/ocr-pdf"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtYcktOcrResultsFile, "src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-results.ndjson"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtYcktOcrFailuresFile, "src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-failures.ndjson"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtYcktOcrSkipsFile, "src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-skips.ndjson"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtYcktOcrJournalFile, "src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-journal.ndjson"), true);
  assert.equal(endsWithPath(OUTPUT_PATHS.hsmtYcktOcrSummaryFile, "src/data/json/05-hsmt/ocr/hsmt-yckt-ocr-summary.json"), true);
});

test("microservices config exposes Redis, RabbitMQ, object storage, and proxy manager settings", () => {
  assert.equal(typeof MICROSERVICES_CONFIG.enabled, "boolean");
  assert.equal(MICROSERVICES_CONFIG.redis.runtimeTokenKey, "auth:runtime-token:current");
  assert.equal(MICROSERVICES_CONFIG.rabbitMq.queues.detailTasks, "detail-tasks");
  assert.equal(MICROSERVICES_CONFIG.rabbitMq.queues.hsmtFileDownloadTasks, "hsmt-file-download-tasks");
  assert.equal(MICROSERVICES_CONFIG.rabbitMq.queues.hsmtOcrTasks, "hsmt-ocr-tasks");
  assert.equal(MICROSERVICES_CONFIG.rabbitMq.connectAttempts > 0, true);
  assert.equal(MICROSERVICES_CONFIG.rabbitMq.connectRetryDelayMs > 0, true);
  assert.equal(MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.hoso > 0, true);
  assert.equal(MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.hsmt > 0, true);
  assert.equal(typeof MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.hsmtOcr, "number");
  assert.equal(
    MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.detail,
    MICROSERVICES_CONFIG.rabbitMq.prefetch
  );
  assert.equal(MICROSERVICES_CONFIG.objectStorage.bucket, "msc-pipeline");
  assert.equal(MICROSERVICES_CONFIG.proxyManager.endpointQuotaKeys.includes("hsmt"), true);
  assert.equal(MICROSERVICES_CONFIG.proxyManager.failureThreshold > 0, true);
  assert.equal(Array.isArray(MICROSERVICES_CONFIG.proxyManager.directFlowKeys), true);
  assert.equal(Array.isArray(MICROSERVICES_CONFIG.proxyManager.flowPools.detail), true);
});

test("HSMT file download config exposes YCKT selection settings", () => {
  assert.equal(["legacy", "compare", "primary-yckt"].includes(SCAN_CONFIG.hsmtFileSelectionMode), true);
  assert.equal(typeof SCAN_CONFIG.hsmtFileArchiveToolPath, "string");
  assert.equal(typeof SCAN_CONFIG.hsmtFileRemoteInfoCache, "boolean");
  assert.equal(SCAN_CONFIG.hsmtFileHeadTimeoutMs > 0, true);
  assert.equal(SCAN_CONFIG.hsmtFileArchiveExtractTimeoutMs > 0, true);
});

test("HSMT YCKT OCR config exposes runtime settings", () => {
  assert.equal(typeof SCAN_CONFIG.hsmtYcktOcrEnabled, "boolean");
  assert.equal(SCAN_CONFIG.hsmtYcktOcrJobs > 0, true);
  assert.equal(SCAN_CONFIG.hsmtYcktOcrLanguages, "vie");
  assert.equal(typeof SCAN_CONFIG.hsmtYcktPythonPath, "string");
  assert.equal(typeof SCAN_CONFIG.hsmtYcktNativeFastPath, "boolean");
  assert.equal(SCAN_CONFIG.hsmtYcktNativePdfMinChars > 0, true);
  assert.equal(SCAN_CONFIG.hsmtYcktNativePdfCheckPages > 0, true);
  assert.equal(SCAN_CONFIG.hsmtYcktOcrTimeoutMs > 0, true);
  assert.equal(["keep_all", "ocr_completed_only", "delete_success"].includes(SCAN_CONFIG.hsmtYcktSelectedPdfRetention), true);
});
