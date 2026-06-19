import { MICROSERVICES_CONFIG, SCAN_CONFIG } from "../config/appConfig.js";

export const MICROSERVICE_IDS = Object.freeze({
  scheduler: "scheduler",
  auth: "auth-redis-service",
  bulk: "streaming-bulk-publisher-service",
  detail: "streaming-detail-worker-service",
  contractorResult: "streaming-contractor-result-worker-service",
  hoso: "streaming-hoso-worker-service",
  hosoExtract: "hoso-extract-service",
  hsmt: "streaming-hsmt-worker-service",
  hsmtExtract: "hsmt-extract-service",
  hsmtFiles: "hsmt-file-download-service",
  hsmtOcrPublisher: "hsmt-yckt-ocr-publisher-service",
  hsmtOcr: "hsmt-yckt-ocr-worker-service",
  mapping: "db-mapper-service",
  dbSetup: "db-setup-service",
  dbImport: "db-import-service",
  proxyManager: "proxy-manager-service"
});

export const OBJECT_KEY_LAYOUT = Object.freeze({
  authAudit: "01-auth/runtime-token-audit/{runId}.json",
  smartSearchGzip: "02-smart-search/gzip/page-{pageNumber}.gz",
  smartSearchRaw: "02-smart-search/raw/smart-search-pages.raw.ndjson",
  smartSearchFiltered: "02-smart-search/clean/filtered.ndjson",
  detailGzip: "03-detail/gzip/{group}/{notifyNo}.gz",
  detailRaw: "03-detail/raw/{group}.ndjson",
  contractorResultGzip: "03-detail/contractor-result/gzip/{group}/{notifyNo}.gz",
  contractorResultRaw: "03-detail/contractor-result/raw/{group}.ndjson",
  hosoListGzip: "04-ho-so/list/gzip/{notifyNo}.gz",
  hosoDetailGzip: "04-ho-so/detail/gzip/{contractId}.gz",
  hosoClean: "04-ho-so/detail/clean/contract-po-detail.clean.ndjson",
  hsmtGzip: "05-hsmt/gzip/{group}/{notifyNo}.gz",
  hsmtExtracted: "05-hsmt/extracted/{group}.ndjson",
  hsmtTechnicalFileChunks: "05-hsmt/files/chunks/technical-requirement-file-chunks.ndjson",
  hsmtTechnicalFile: "05-hsmt/files/download/{group}/{notifyNo}__{fileName}__{fileId}.{ext}",
  hsmtYcktSelection: "05-hsmt/files/selection/yckt-file-selection-manifest.ndjson",
  hsmtYcktSelectedSource: "05-hsmt/files/selected-source/{packageKey}__{fileId}__{fileName}",
  hsmtYcktSelectedPdf: "05-hsmt/files/selected-pdf/{packageKey}__{fileId}__{fileName}",
  hsmtYcktDownloadManifest: "05-hsmt/files/download/yckt-download-manifest.ndjson",
  hsmtYcktOcrResults: "05-hsmt/ocr/hsmt-yckt-ocr-results.ndjson",
  hsmtYcktOcrFailures: "05-hsmt/ocr/hsmt-yckt-ocr-failures.ndjson",
  hsmtYcktOcrSkips: "05-hsmt/ocr/hsmt-yckt-ocr-skips.ndjson",
  hsmtYcktOcrJournal: "05-hsmt/ocr/hsmt-yckt-ocr-journal.ndjson",
  hsmtYcktOcrSummary: "05-hsmt/ocr/hsmt-yckt-ocr-summary.json",
  hsmtYcktOcrPdf: "05-hsmt/ocr-pdf/{packageKey}__{fileId}__{fileName}.ocr.pdf"
});

function queueList(queues) {
  return Object.values(queues);
}

function service(id, definition) {
  return {
    id,
    consumes: [],
    produces: [],
    reads: [],
    writes: [],
    usesProxy: false,
    usesRuntimeToken: false,
    runtime: {},
    ...definition
  };
}

function edge(from, to, label) {
  return { from, to, label };
}

export function buildPipelineTopology({
  microservicesConfig = MICROSERVICES_CONFIG,
  scanConfig = SCAN_CONFIG
} = {}) {
  const queues = microservicesConfig.rabbitMq.queues;
  const totalDetailRequestSlots = scanConfig.detailGroupParallelism * scanConfig.detailConcurrencyPerGroup;

  const services = [
    service(MICROSERVICE_IDS.scheduler, {
      name: "Scheduler",
      flowNumber: "0",
      script: "scheduler:start",
      role: "Chay pipeline theo lich cron, co lock tranh chay chong phien.",
      produces: [queues.bulkScanTasks],
      runtime: {
        enabled: microservicesConfig.scheduler.enabled,
        cron: microservicesConfig.scheduler.cron,
        timezone: microservicesConfig.scheduler.timezone,
        command: microservicesConfig.scheduler.command,
        runOnStart: microservicesConfig.scheduler.runOnStart,
        lockFile: microservicesConfig.scheduler.lockFile
      }
    }),
    service(MICROSERVICE_IDS.auth, {
      name: "Auth Redis Service",
      flowNumber: "1",
      script: "auth:token:redis",
      role: "Lay token/cookie runtime va cap nhat token dung chung.",
      writes: [OBJECT_KEY_LAYOUT.authAudit],
      runtime: {
        redisRuntimeTokenKey: microservicesConfig.redis.runtimeTokenKey,
        redisRuntimeTokenTtlSeconds: microservicesConfig.redis.runtimeTokenTtlSeconds
      }
    }),
    service(MICROSERVICE_IDS.bulk, {
      name: "Streaming Bulk Publisher",
      flowNumber: "2",
      script: "stream:bulk",
      role: "Tai smart-search gzip, tao filtered.ndjson va phat task theo notifyNo.",
      consumes: [queues.bulkScanTasks],
      produces: [queues.detailTasks, queues.contractorResultTasks, queues.hosoTasks],
      writes: [OBJECT_KEY_LAYOUT.smartSearchGzip, OBJECT_KEY_LAYOUT.smartSearchRaw, OBJECT_KEY_LAYOUT.smartSearchFiltered],
      usesProxy: true,
      usesRuntimeToken: true,
      runtime: {
        concurrency: scanConfig.concurrency,
        requestDelayMs: 0,
        requestTimeoutMs: scanConfig.requestTimeoutMs,
        pageStart: scanConfig.pageStart,
        pageEnd: scanConfig.pageEnd,
        pageSize: scanConfig.pageSize
      }
    }),
    service(MICROSERVICE_IDS.detail, {
      name: "Streaming Detail Worker",
      flowNumber: "3.1",
      script: "stream:worker:detail",
      role: "Tai detail gzip chinh va phat batch HSMT khi detail raw san sang.",
      consumes: [queues.detailTasks],
      produces: [queues.hsmtTasks],
      reads: [OBJECT_KEY_LAYOUT.smartSearchFiltered],
      writes: [
        OBJECT_KEY_LAYOUT.detailGzip,
        OBJECT_KEY_LAYOUT.detailRaw
      ],
      usesProxy: true,
      usesRuntimeToken: true,
      runtime: {
        groupParallelism: scanConfig.detailGroupParallelism,
        concurrencyPerGroup: scanConfig.detailConcurrencyPerGroup,
        totalRequestSlots: totalDetailRequestSlots,
        prefetch: microservicesConfig.rabbitMq.workerPrefetch.detail,
        requestDelayMs: scanConfig.detailRequestDelayMs,
        redistributeIdleGroupConcurrency: scanConfig.detailRedistributeIdleGroupConcurrency,
        hsmtBatchSize: microservicesConfig.streaming.detailHsmtBatchSize,
        contractorResultEnabled: false
      }
    }),
    service(MICROSERVICE_IDS.contractorResult, {
      name: "Streaming Contractor-result Worker",
      flowNumber: "3.2",
      script: "stream:worker:contractor-result",
      role: "Tai contractor-result rieng de khong chan detail chinh va HSMT.",
      consumes: [queues.contractorResultTasks],
      reads: [OBJECT_KEY_LAYOUT.smartSearchFiltered],
      writes: [
        OBJECT_KEY_LAYOUT.contractorResultGzip,
        OBJECT_KEY_LAYOUT.contractorResultRaw
      ],
      usesProxy: true,
      usesRuntimeToken: true,
      runtime: {
        groupParallelism: scanConfig.detailGroupParallelism,
        concurrencyPerGroup: scanConfig.detailConcurrencyPerGroup,
        totalRequestSlots: totalDetailRequestSlots,
        prefetch: microservicesConfig.rabbitMq.workerPrefetch.contractorResult,
        requestDelayMs: scanConfig.detailRequestDelayMs,
        redistributeIdleGroupConcurrency: scanConfig.detailRedistributeIdleGroupConcurrency,
        contractorResultEnabled: scanConfig.detailContractorResultEnabled
      }
    }),
    service(MICROSERVICE_IDS.hoso, {
      name: "Streaming Ho-so Worker",
      flowNumber: "4",
      script: "stream:worker:hoso",
      role: "Goi list-contract-for-po va detail-by-id-for-po trong pham vi filtered.ndjson.",
      consumes: [queues.hosoTasks],
      writes: [OBJECT_KEY_LAYOUT.hosoListGzip, OBJECT_KEY_LAYOUT.hosoDetailGzip, OBJECT_KEY_LAYOUT.hosoClean],
      usesProxy: true,
      usesRuntimeToken: true,
      runtime: {
        listConcurrency: scanConfig.contractPoListConcurrency,
        detailConcurrency: scanConfig.contractPoDetailConcurrency,
        prefetch: microservicesConfig.rabbitMq.workerPrefetch.hoso,
        listRequestDelayMs: scanConfig.contractPoListRequestDelayMs,
        detailRequestDelayMs: scanConfig.contractPoDetailRequestDelayMs,
        sourceMode: scanConfig.contractPoSourceMode
      }
    }),
    service(MICROSERVICE_IDS.hosoExtract, {
      name: "Hoso Extract Service",
      flowNumber: "4.1",
      script: "scan:gzip:hoso:extract",
      role: "Giai nen/rebuild Contract PO raw-clean offline.",
      reads: [OBJECT_KEY_LAYOUT.hosoListGzip, OBJECT_KEY_LAYOUT.hosoDetailGzip],
      produces: [queues.mappingTasks],
      writes: [OBJECT_KEY_LAYOUT.hosoClean],
      runtime: {
        cpuBound: true,
        usesExternalNetwork: false
      }
    }),
    service(MICROSERVICE_IDS.hsmt, {
      name: "Streaming HSMT Worker",
      flowNumber: "5",
      script: "stream:worker:hsmt",
      role: "Tai HSMT gzip theo batch detail-ready, co enrich tu raw detail rut gon.",
      consumes: [queues.hsmtTasks],
      produces: [queues.hsmtExtractTasks],
      reads: [OBJECT_KEY_LAYOUT.detailRaw],
      writes: [OBJECT_KEY_LAYOUT.hsmtGzip],
      usesProxy: true,
      usesRuntimeToken: true,
      runtime: {
        groupParallelism: scanConfig.hsmtGroupParallelism,
        concurrencyPerGroup: scanConfig.hsmtConcurrencyPerGroup,
        requestDelayMs: scanConfig.hsmtRequestDelayMs,
        batchPrefetch: microservicesConfig.rabbitMq.workerPrefetch.hsmt,
        enabledGroups: scanConfig.hsmtEnabledGroups
      }
    }),
    service(MICROSERVICE_IDS.hsmtExtract, {
      name: "HSMT Extract Service",
      flowNumber: "5.1",
      script: "scan:gzip:hsmt:extract",
      role: "Giai nen HSMT gzip offline va phat task tai file ky thuat.",
      consumes: [queues.hsmtExtractTasks],
      produces: [queues.hsmtFileDownloadTasks, queues.mappingTasks],
      reads: [OBJECT_KEY_LAYOUT.hsmtGzip],
      writes: [OBJECT_KEY_LAYOUT.hsmtExtracted],
      runtime: {
        cpuBound: true,
        usesExternalNetwork: false
      }
    }),
    service(MICROSERVICE_IDS.hsmtFiles, {
      name: "HSMT File Download Service",
      flowNumber: "5.2",
      script: "scan:gzip:hsmt:files",
      role: "Tai binary file yeu cau ky thuat theo fileId; mode moi chon primary YCKT va handoff selected PDF cho OCR.",
      consumes: [queues.hsmtFileDownloadTasks],
      reads: [OBJECT_KEY_LAYOUT.hsmtExtracted],
      writes: [
        OBJECT_KEY_LAYOUT.hsmtTechnicalFileChunks,
        OBJECT_KEY_LAYOUT.hsmtTechnicalFile,
        OBJECT_KEY_LAYOUT.hsmtYcktSelection,
        OBJECT_KEY_LAYOUT.hsmtYcktSelectedSource,
        OBJECT_KEY_LAYOUT.hsmtYcktSelectedPdf,
        OBJECT_KEY_LAYOUT.hsmtYcktDownloadManifest
      ],
      usesProxy: true,
      usesRuntimeToken: true,
      runtime: {
        concurrency: scanConfig.hsmtFileDownloadConcurrency,
        requestDelayMs: scanConfig.hsmtFileDownloadDelayMs,
        requestTimeoutMs: scanConfig.hsmtFileDownloadTimeoutMs,
        retryDelayMs: scanConfig.hsmtFileDownloadRetryDelayMs,
        maxAttempts: scanConfig.hsmtFileDownloadMaxAttempts,
        chunkSize: scanConfig.hsmtFileDownloadChunkSize,
        selectionMode: scanConfig.hsmtFileSelectionMode,
        archiveToolPath: scanConfig.hsmtFileArchiveToolPath
      }
    }),
    service(MICROSERVICE_IDS.hsmtOcrPublisher, {
      name: "HSMT YCKT OCR Publisher",
      flowNumber: "5.3a",
      script: "stream:hsmt:ocr:publish",
      role: "Doc manifest download YCKT, loc selected PDF va phat task OCR qua RabbitMQ.",
      produces: [queues.hsmtOcrTasks],
      reads: [OBJECT_KEY_LAYOUT.hsmtYcktDownloadManifest],
      writes: [OBJECT_KEY_LAYOUT.hsmtYcktOcrSkips],
      runtime: {
        usesExternalNetwork: false,
        requirePrimaryYcktMode: true
      }
    }),
    service(MICROSERVICE_IDS.hsmtOcr, {
      name: "HSMT YCKT OCR Worker",
      flowNumber: "5.3b",
      script: "stream:worker:hsmt-ocr",
      role: "OCR selected PDF YCKT bang pdfplumber/ocrmypdf va ghi searchable PDF cung manifest audit.",
      consumes: [queues.hsmtOcrTasks],
      reads: [OBJECT_KEY_LAYOUT.hsmtYcktSelectedPdf],
      writes: [
        OBJECT_KEY_LAYOUT.hsmtYcktOcrResults,
        OBJECT_KEY_LAYOUT.hsmtYcktOcrFailures,
        OBJECT_KEY_LAYOUT.hsmtYcktOcrJournal,
        OBJECT_KEY_LAYOUT.hsmtYcktOcrSummary,
        OBJECT_KEY_LAYOUT.hsmtYcktOcrPdf
      ],
      runtime: {
        enabled: scanConfig.hsmtYcktOcrEnabled,
        prefetch: microservicesConfig.rabbitMq.workerPrefetch.hsmtOcr,
        ocrJobs: scanConfig.hsmtYcktOcrJobs,
        ocrLanguages: scanConfig.hsmtYcktOcrLanguages,
        nativeFastPath: scanConfig.hsmtYcktNativeFastPath,
        timeoutMs: scanConfig.hsmtYcktOcrTimeoutMs,
        selectedPdfRetention: scanConfig.hsmtYcktSelectedPdfRetention,
        usesExternalNetwork: false,
        usesOcrToolchain: true
      }
    }),
    service(MICROSERVICE_IDS.mapping, {
      name: "DB Mapper Service",
      flowNumber: "6",
      script: "internal mapper in db:import:*",
      role: "Map NDJSON crawl/raw trong bo nho va chi chon cot can insert DB.",
      consumes: [queues.mappingTasks],
      produces: [queues.dbImportTasks],
      reads: [OBJECT_KEY_LAYOUT.detailRaw, OBJECT_KEY_LAYOUT.contractorResultRaw, OBJECT_KEY_LAYOUT.hosoClean, OBJECT_KEY_LAYOUT.hsmtExtracted],
      runtime: {
        usesExternalNetwork: false,
        importsDatabase: false
      }
    }),
    service(MICROSERVICE_IDS.dbSetup, {
      name: "DB Setup Service",
      flowNumber: "7",
      script: "db:setup",
      role: "Tao database/schema/table neu thieu.",
      consumes: [queues.dbImportTasks],
      produces: [queues.dbImportTasks],
      runtime: {
        usesSqlServer: true
      }
    }),
    service(MICROSERVICE_IDS.dbImport, {
      name: "DB Import Service",
      flowNumber: "8",
      script: "db:import:procurement / db:import:contract-po / db:import:hsmt-yckt-files",
      role: "Map tu NDJSON crawl/raw va insert/upsert du lieu vao SQL Server; cap nhat FileTaiLieu HSMT bang selected YCKT PDF/OCR metadata.",
      consumes: [queues.dbImportTasks],
      reads: [
        OBJECT_KEY_LAYOUT.smartSearchFiltered,
        OBJECT_KEY_LAYOUT.detailRaw,
        OBJECT_KEY_LAYOUT.contractorResultRaw,
        OBJECT_KEY_LAYOUT.hosoClean,
        OBJECT_KEY_LAYOUT.hsmtYcktDownloadManifest,
        OBJECT_KEY_LAYOUT.hsmtYcktOcrResults
      ],
      runtime: {
        usesSqlServer: true,
        updatesHoSoMoiThauFileTaiLieu: true
      }
    }),
    service(MICROSERVICE_IDS.proxyManager, {
      name: "Proxy Manager Service",
      flowNumber: "infra",
      script: null,
      role: "Cap proxy lease, rate-limit theo endpoint va cooldown proxy loi.",
      runtime: {
        enabled: microservicesConfig.proxyManager.enabled,
        url: microservicesConfig.proxyManager.url,
        leaseTtlMs: microservicesConfig.proxyManager.leaseTtlMs,
        endpointQuotaKeys: microservicesConfig.proxyManager.endpointQuotaKeys
      }
    })
  ];

  const edges = [
    edge(MICROSERVICE_IDS.scheduler, MICROSERVICE_IDS.auth, "trigger"),
    edge(MICROSERVICE_IDS.scheduler, MICROSERVICE_IDS.bulk, queues.bulkScanTasks),
    edge(MICROSERVICE_IDS.auth, "redis", microservicesConfig.redis.runtimeTokenKey),
    edge("redis", MICROSERVICE_IDS.bulk, "runtime token"),
    edge("redis", MICROSERVICE_IDS.detail, "runtime token"),
    edge("redis", MICROSERVICE_IDS.contractorResult, "runtime token"),
    edge("redis", MICROSERVICE_IDS.hoso, "runtime token"),
    edge("redis", MICROSERVICE_IDS.hsmt, "runtime token"),
    edge("redis", MICROSERVICE_IDS.hsmtFiles, "runtime token"),
    edge(MICROSERVICE_IDS.bulk, MICROSERVICE_IDS.detail, queues.detailTasks),
    edge(MICROSERVICE_IDS.bulk, MICROSERVICE_IDS.contractorResult, queues.contractorResultTasks),
    edge(MICROSERVICE_IDS.bulk, MICROSERVICE_IDS.hoso, queues.hosoTasks),
    edge(MICROSERVICE_IDS.detail, MICROSERVICE_IDS.hsmt, queues.hsmtTasks),
    edge(MICROSERVICE_IDS.hoso, MICROSERVICE_IDS.hosoExtract, "object storage gzip"),
    edge(MICROSERVICE_IDS.hsmt, MICROSERVICE_IDS.hsmtExtract, queues.hsmtExtractTasks),
    edge(MICROSERVICE_IDS.hsmtExtract, MICROSERVICE_IDS.hsmtFiles, queues.hsmtFileDownloadTasks),
    edge(MICROSERVICE_IDS.hsmtFiles, MICROSERVICE_IDS.hsmtOcrPublisher, OBJECT_KEY_LAYOUT.hsmtYcktDownloadManifest),
    edge(MICROSERVICE_IDS.hsmtOcrPublisher, MICROSERVICE_IDS.hsmtOcr, queues.hsmtOcrTasks),
    edge(MICROSERVICE_IDS.hosoExtract, MICROSERVICE_IDS.mapping, queues.mappingTasks),
    edge(MICROSERVICE_IDS.hsmtExtract, MICROSERVICE_IDS.mapping, queues.mappingTasks),
    edge(MICROSERVICE_IDS.mapping, MICROSERVICE_IDS.dbSetup, queues.dbImportTasks),
    edge(MICROSERVICE_IDS.dbSetup, MICROSERVICE_IDS.dbImport, "schema ready"),
    edge(MICROSERVICE_IDS.proxyManager, MICROSERVICE_IDS.bulk, "proxy lease"),
    edge(MICROSERVICE_IDS.proxyManager, MICROSERVICE_IDS.detail, "proxy lease"),
    edge(MICROSERVICE_IDS.proxyManager, MICROSERVICE_IDS.contractorResult, "proxy lease"),
    edge(MICROSERVICE_IDS.proxyManager, MICROSERVICE_IDS.hoso, "proxy lease"),
    edge(MICROSERVICE_IDS.proxyManager, MICROSERVICE_IDS.hsmt, "proxy lease"),
    edge(MICROSERVICE_IDS.proxyManager, MICROSERVICE_IDS.hsmtFiles, "proxy lease")
  ];

  return {
    enabled: microservicesConfig.enabled,
    deploymentMode: microservicesConfig.deploymentMode,
    serviceName: microservicesConfig.serviceName,
    queues: microservicesConfig.rabbitMq.queues,
    queueList: queueList(microservicesConfig.rabbitMq.queues),
    sharedResources: {
      redis: microservicesConfig.redis,
      rabbitMq: {
        exchange: microservicesConfig.rabbitMq.exchange,
        deadLetterExchange: microservicesConfig.rabbitMq.deadLetterExchange,
        prefetch: microservicesConfig.rabbitMq.prefetch,
        workerPrefetch: microservicesConfig.rabbitMq.workerPrefetch
      },
      objectStorage: {
        provider: microservicesConfig.objectStorage.provider,
        endpoint: microservicesConfig.objectStorage.endpoint,
        region: microservicesConfig.objectStorage.region,
        bucket: microservicesConfig.objectStorage.bucket,
        keyPrefix: microservicesConfig.objectStorage.keyPrefix,
        forcePathStyle: microservicesConfig.objectStorage.forcePathStyle
      },
      proxyManager: microservicesConfig.proxyManager
    },
    objectKeyLayout: OBJECT_KEY_LAYOUT,
    services,
    edges
  };
}

export function findService(topology, serviceId) {
  return topology.services.find((item) => item.id === serviceId) ?? null;
}
