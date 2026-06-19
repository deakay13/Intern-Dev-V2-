import assert from "node:assert/strict";
import { test } from "node:test";
import { MICROSERVICES_CONFIG, SCAN_CONFIG } from "../src/config/appConfig.js";
import {
  buildPipelineTopology,
  findService,
  MICROSERVICE_IDS
} from "../src/microservices/pipelineTopology.js";

test("microservices topology follows the diagram dependencies", () => {
  const topology = buildPipelineTopology();
  const edgeKeys = new Set(topology.edges.map((edge) => `${edge.from}->${edge.to}`));

  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.scheduler}->${MICROSERVICE_IDS.auth}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.bulk}->${MICROSERVICE_IDS.detail}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.bulk}->${MICROSERVICE_IDS.contractorResult}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.bulk}->${MICROSERVICE_IDS.hoso}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.detail}->${MICROSERVICE_IDS.hsmt}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.hsmt}->${MICROSERVICE_IDS.hsmtExtract}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.hsmtExtract}->${MICROSERVICE_IDS.hsmtFiles}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.hsmtFiles}->${MICROSERVICE_IDS.hsmtOcrPublisher}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.hsmtOcrPublisher}->${MICROSERVICE_IDS.hsmtOcr}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.mapping}->${MICROSERVICE_IDS.dbSetup}`), true);
  assert.equal(edgeKeys.has(`${MICROSERVICE_IDS.dbSetup}->${MICROSERVICE_IDS.dbImport}`), true);
});

test("microservices topology keeps existing request and delay configuration", () => {
  const topology = buildPipelineTopology();
  const bulk = findService(topology, MICROSERVICE_IDS.bulk);
  const detail = findService(topology, MICROSERVICE_IDS.detail);
  const contractorResult = findService(topology, MICROSERVICE_IDS.contractorResult);
  const hoso = findService(topology, MICROSERVICE_IDS.hoso);
  const hsmt = findService(topology, MICROSERVICE_IDS.hsmt);
  const hsmtFiles = findService(topology, MICROSERVICE_IDS.hsmtFiles);
  const hsmtOcr = findService(topology, MICROSERVICE_IDS.hsmtOcr);
  const dbImport = findService(topology, MICROSERVICE_IDS.dbImport);

  assert.equal(bulk.runtime.concurrency, SCAN_CONFIG.concurrency);
  assert.equal(detail.runtime.concurrencyPerGroup, SCAN_CONFIG.detailConcurrencyPerGroup);
  assert.equal(detail.runtime.requestDelayMs, SCAN_CONFIG.detailRequestDelayMs);
  assert.equal(detail.runtime.prefetch, MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.detail);
  assert.equal(detail.runtime.hsmtBatchSize, MICROSERVICES_CONFIG.streaming.detailHsmtBatchSize);
  assert.equal(contractorResult.runtime.concurrencyPerGroup, SCAN_CONFIG.detailConcurrencyPerGroup);
  assert.equal(contractorResult.runtime.requestDelayMs, SCAN_CONFIG.detailRequestDelayMs);
  assert.equal(contractorResult.runtime.prefetch, MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.contractorResult);
  assert.equal(hoso.runtime.listConcurrency, SCAN_CONFIG.contractPoListConcurrency);
  assert.equal(hoso.runtime.prefetch, MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.hoso);
  assert.equal(hoso.runtime.detailRequestDelayMs, SCAN_CONFIG.contractPoDetailRequestDelayMs);
  assert.equal(hsmt.runtime.concurrencyPerGroup, SCAN_CONFIG.hsmtConcurrencyPerGroup);
  assert.equal(hsmt.runtime.requestDelayMs, SCAN_CONFIG.hsmtRequestDelayMs);
  assert.equal(hsmt.runtime.batchPrefetch, MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.hsmt);
  assert.equal(hsmtFiles.runtime.concurrency, SCAN_CONFIG.hsmtFileDownloadConcurrency);
  assert.equal(hsmtFiles.runtime.requestDelayMs, SCAN_CONFIG.hsmtFileDownloadDelayMs);
  assert.equal(hsmtFiles.runtime.requestTimeoutMs, SCAN_CONFIG.hsmtFileDownloadTimeoutMs);
  assert.equal(hsmtFiles.runtime.retryDelayMs, SCAN_CONFIG.hsmtFileDownloadRetryDelayMs);
  assert.equal(hsmtFiles.runtime.maxAttempts, SCAN_CONFIG.hsmtFileDownloadMaxAttempts);
  assert.equal(hsmtFiles.runtime.selectionMode, SCAN_CONFIG.hsmtFileSelectionMode);
  assert.equal(hsmtFiles.runtime.archiveToolPath, SCAN_CONFIG.hsmtFileArchiveToolPath);
  assert.equal(hsmtFiles.writes.some((item) => item.includes("selected-pdf")), true);
  assert.equal(hsmtOcr.runtime.prefetch, MICROSERVICES_CONFIG.rabbitMq.workerPrefetch.hsmtOcr);
  assert.equal(hsmtOcr.runtime.ocrJobs, SCAN_CONFIG.hsmtYcktOcrJobs);
  assert.equal(hsmtOcr.runtime.ocrLanguages, SCAN_CONFIG.hsmtYcktOcrLanguages);
  assert.equal(hsmtOcr.runtime.nativeFastPath, SCAN_CONFIG.hsmtYcktNativeFastPath);
  assert.equal(hsmtOcr.writes.some((item) => item.includes("ocr-pdf")), true);
  assert.equal(dbImport.reads.some((item) => item.includes("yckt-download-manifest")), true);
  assert.equal(dbImport.runtime.updatesHoSoMoiThauFileTaiLieu, true);
  assert.deepEqual(topology.sharedResources.rabbitMq.workerPrefetch, MICROSERVICES_CONFIG.rabbitMq.workerPrefetch);
});

test("microservices topology exposes configured queues and proxy dependencies", () => {
  const topology = buildPipelineTopology();
  const queueList = new Set(topology.queueList);
  const proxiedServices = topology.services.filter((service) => service.usesProxy).map((service) => service.id);

  assert.equal(queueList.has(MICROSERVICES_CONFIG.rabbitMq.queues.detailTasks), true);
  assert.equal(queueList.has(MICROSERVICES_CONFIG.rabbitMq.queues.contractorResultTasks), true);
  assert.equal(queueList.has(MICROSERVICES_CONFIG.rabbitMq.queues.hsmtTasks), true);
  assert.equal(queueList.has(MICROSERVICES_CONFIG.rabbitMq.queues.hsmtOcrTasks), true);
  assert.equal(queueList.has(MICROSERVICES_CONFIG.rabbitMq.queues.dbImportTasks), true);
  assert.deepEqual(proxiedServices.sort(), [
    MICROSERVICE_IDS.bulk,
    MICROSERVICE_IDS.contractorResult,
    MICROSERVICE_IDS.detail,
    MICROSERVICE_IDS.hoso,
    MICROSERVICE_IDS.hsmt,
    MICROSERVICE_IDS.hsmtFiles
  ].sort());
});
