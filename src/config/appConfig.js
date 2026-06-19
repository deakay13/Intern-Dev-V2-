import dotenv from "dotenv";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = join(__dirname, "..", "..");
export const DATA_JSON_DIR = join(PROJECT_ROOT, "src", "data", "json");
export const DATA_LOG_DIR = join(PROJECT_ROOT, "src", "data", "log");

function toInt(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isInteger(parsed) ? parsed : fallback;
}

function toPositiveInt(value, fallback) {
  const parsed = toInt(value, fallback);
  return parsed > 0 ? parsed : fallback;
}

function toBoolean(value, fallback) {
  if (value === undefined || value === "") {
    return fallback;
  }

  if (String(value).toLowerCase() === "true") {
    return true;
  }

  if (String(value).toLowerCase() === "false") {
    return false;
  }

  return fallback;
}

function trimTrailingSlash(value) {
  return String(value ?? "").replace(/\/+$/, "");
}

function trimValue(value, fallback = "") {
  const normalized = String(value ?? "").trim();
  return normalized === "" ? fallback : normalized;
}

function parseSqlServerName(value, fallback = "localhost") {
  const rawServer = trimValue(value, fallback);
  const [server, instanceName] = rawServer.split("\\");
  return {
    rawServer,
    server: trimValue(server, fallback),
    instanceName: trimValue(instanceName)
  };
}

function resolveDateTimeValue(value, fallback) {
  const rawValue = value === undefined || value === "" ? fallback : value;
  if (String(rawValue).toLowerCase() === "now") {
    return new Date().toISOString();
  }
  return rawValue;
}

function toMergeMode(value, fallback = "incremental") {
  const normalized = String(value || fallback).trim().toLowerCase();
  return ["incremental", "replace"].includes(normalized) ? normalized : fallback;
}

function toStringChoice(value, allowedValues, fallback) {
  const normalized = String(value || fallback).trim().toLowerCase();
  return allowedValues.includes(normalized) ? normalized : fallback;
}

function toCsvList(value, fallback = "") {
  return String(value || fallback)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const rabbitMqPrefetch = toPositiveInt(process.env.RABBITMQ_PREFETCH, 3);

export const PORTAL_ORIGIN = trimTrailingSlash(
  process.env.PORTAL_ORIGIN || "https://muasamcong.mpi.gov.vn"
);

export const PORTAL_PAGE_URL =
  process.env.PORTAL_PAGE_URL ||
  `${PORTAL_ORIGIN}/web/guest/contractor-selection?render=index`;

export const SMART_SEARCH_URL =
  process.env.SMART_SEARCH_URL ||
  `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/smart/search`;

export const DETAIL_ENDPOINT_URLS = {
  ldt:
    process.env.DETAIL_URL_LDT ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_ttc_ldt?token=`,
  vkAdb:
    process.env.DETAIL_URL_VK_ADB ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_ttc_vk_adb?token=`,
  onlineReoffer:
    process.env.DETAIL_URL_CGTTRG ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/online-reoffer/detail`
};

export const CONTRACTOR_RESULT_ENDPOINT_URLS = {
  expose:
    process.env.CONTRACTOR_RESULT_URL_EXPOSE ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/expose/contractor-input-result/get?token=`,
  detail:
    process.env.CONTRACTOR_RESULT_URL_DETAIL ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/contractor-input-result/get`
};

export const CONTRACT_PO_ENDPOINT_URLS = {
  list:
    process.env.CONTRACT_PO_LIST_URL ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/econsign/contract-info/list-contract-for-po?token=`,
  detail:
    process.env.CONTRACT_PO_DETAIL_URL ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/econsign/contract-info/detail-by-id-for-po?token=`
};

export const HSMT_ENDPOINT_URLS = {
  tbmcgtt:
    process.env.HSMT_URL_TBMCGTT ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/lcnt_tbmcgtt_hsmt`,
  tbmt:
    process.env.HSMT_URL_TBMT ||
    `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/lcnt_tbmt_hsmt?token=`
};

export const FILE_DOWNLOAD_URLS = {
  browserPublic:
    process.env.FILE_DOWNLOAD_BROWSER_PUBLIC_URL ||
    "http://localhost:1234/api/download/file/browser/public?fileId="
};

export const SCAN_CONFIG = {
  pageStart: toInt(process.env.PAGE_START, 0),
  pageEnd: toInt(process.env.PAGE_END, 199),
  pageSize: toPositiveInt(process.env.PAGE_SIZE, 50),
  concurrency: toPositiveInt(process.env.CONCURRENCY, 10),
  requestTimeoutMs: toPositiveInt(process.env.REQUEST_TIMEOUT_MS, 30000),
  retryDelayMs: toPositiveInt(process.env.RETRY_DELAY_MS, 30000),
  adaptiveConcurrency: toBoolean(process.env.ADAPTIVE_CONCURRENCY, true),
  adaptiveStableSuccesses: toPositiveInt(process.env.ADAPTIVE_STABLE_SUCCESSES, 25),
  adaptiveShortCooldownMs: toPositiveInt(process.env.ADAPTIVE_SHORT_COOLDOWN_MS, 60000),
  forceRefresh: toBoolean(process.env.FORCE_REFRESH, true),
  mergeMode: toMergeMode(process.env.MERGE_MODE),
  earlyExitOnExisting: toBoolean(process.env.SCAN_EARLY_EXIT_ON_EXISTING, true),
  keyword: process.env.SEARCH_KEYWORD || "",
  statusForNotify: process.env.STATUS_FOR_NOTIFY || "CNTTT",
  bidCloseDateTo: resolveDateTimeValue(process.env.BID_CLOSE_DATE_TO, "now"),
  detailForceRefresh: toBoolean(process.env.DETAIL_FORCE_REFRESH, false),
  detailRequestDelayMs: toInt(process.env.DETAIL_REQUEST_DELAY_MS, 0),
  detailGroupParallelism: toPositiveInt(process.env.DETAIL_GROUP_PARALLELISM, 3),
  detailConcurrencyPerGroup: toPositiveInt(process.env.DETAIL_CONCURRENCY_PER_GROUP, 1),
  detailRedistributeIdleGroupConcurrency: toBoolean(process.env.DETAIL_REDISTRIBUTE_IDLE_GROUP_CONCURRENCY, true),
  detailMaxAttempts: toPositiveInt(process.env.DETAIL_MAX_ATTEMPTS, 12),
  detailCooldownMs: toPositiveInt(process.env.DETAIL_COOLDOWN_MS, 180000),
  detailCooldownEveryFailures: toPositiveInt(process.env.DETAIL_COOLDOWN_EVERY_FAILURES, 3),
  detailExtractRawEnabled: toBoolean(process.env.DETAIL_EXTRACT_RAW_ENABLED, true),
  detailContractorResultEnabled: toBoolean(process.env.DETAIL_CONTRACTOR_RESULT_ENABLED, false),
  detailContractorResultForceRefresh: toBoolean(process.env.DETAIL_CONTRACTOR_RESULT_FORCE_REFRESH, false),
  detailContractorResultRequired: toBoolean(process.env.DETAIL_CONTRACTOR_RESULT_REQUIRED, false),
  detailEnabledBidForms: (process.env.DETAIL_ENABLED_BID_FORMS || "CGTT,CHCT,DTHC,DTRR,TVCN,KHAC,CGTTRG")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
  contractPoConcurrency: toPositiveInt(process.env.CONTRACT_PO_CONCURRENCY, 3),
  contractPoRequestDelayMs: toInt(process.env.CONTRACT_PO_REQUEST_DELAY_MS, 150),
  contractPoPipelineEnabled: toBoolean(process.env.CONTRACT_PO_PIPELINE_ENABLED, true),
  contractPoListConcurrency: toPositiveInt(process.env.CONTRACT_PO_LIST_CONCURRENCY, toPositiveInt(process.env.CONTRACT_PO_CONCURRENCY, 3)),
  contractPoDetailConcurrency: toPositiveInt(process.env.CONTRACT_PO_DETAIL_CONCURRENCY, toPositiveInt(process.env.CONTRACT_PO_CONCURRENCY, 3)),
  contractPoListRequestDelayMs: toInt(process.env.CONTRACT_PO_LIST_REQUEST_DELAY_MS, toInt(process.env.CONTRACT_PO_REQUEST_DELAY_MS, 150)),
  contractPoDetailRequestDelayMs: toInt(process.env.CONTRACT_PO_DETAIL_REQUEST_DELAY_MS, toInt(process.env.CONTRACT_PO_REQUEST_DELAY_MS, 150)),
  contractPoForceRefresh: toBoolean(process.env.CONTRACT_PO_FORCE_REFRESH, false),
  contractPoMaxAttempts: toPositiveInt(process.env.CONTRACT_PO_MAX_ATTEMPTS, 12),
  contractPoCooldownMs: toPositiveInt(process.env.CONTRACT_PO_COOLDOWN_MS, 180000),
  contractPoCooldownEveryFailures: toPositiveInt(process.env.CONTRACT_PO_COOLDOWN_EVERY_FAILURES, 3),
  contractPoSourceMode: trimValue(process.env.CONTRACT_PO_SOURCE_MODE, "filtered-list-discovery"),
  hsmtEnabledGroups: (process.env.HSMT_ENABLED_GROUPS || "detail,ttc-ldt,ttc-vk-adb")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
  hsmtForceRefresh: toBoolean(process.env.HSMT_FORCE_REFRESH, false),
  hsmtGroupParallelism: toPositiveInt(process.env.HSMT_GROUP_PARALLELISM, 1),
  hsmtConcurrencyPerGroup: toPositiveInt(process.env.HSMT_CONCURRENCY_PER_GROUP, 2),
  hsmtRequestDelayMs: toInt(process.env.HSMT_REQUEST_DELAY_MS, 300),
  hsmtMaxAttempts: toPositiveInt(process.env.HSMT_MAX_ATTEMPTS, 12),
  hsmtCooldownMs: toPositiveInt(process.env.HSMT_COOLDOWN_MS, 180000),
  hsmtCooldownEveryFailures: toPositiveInt(process.env.HSMT_COOLDOWN_EVERY_FAILURES, 3),
  hsmtFileDownloadConcurrency: toPositiveInt(process.env.HSMT_FILE_DOWNLOAD_CONCURRENCY, 2),
  hsmtFileDownloadDelayMs: toInt(process.env.HSMT_FILE_DOWNLOAD_DELAY_MS, 200),
  hsmtFileDownloadTimeoutMs: toPositiveInt(process.env.HSMT_FILE_DOWNLOAD_TIMEOUT_MS, toPositiveInt(process.env.REQUEST_TIMEOUT_MS, 30000)),
  hsmtFileDownloadRetryDelayMs: toPositiveInt(process.env.HSMT_FILE_DOWNLOAD_RETRY_DELAY_MS, toPositiveInt(process.env.RETRY_DELAY_MS, 30000)),
  hsmtFileDownloadMaxAttempts: toPositiveInt(process.env.HSMT_FILE_DOWNLOAD_MAX_ATTEMPTS, toPositiveInt(process.env.HSMT_MAX_ATTEMPTS, 12)),
  hsmtFileDownloadForceRefresh: toBoolean(process.env.HSMT_FILE_DOWNLOAD_FORCE_REFRESH, false),
  hsmtFileDownloadChunkSize: toPositiveInt(process.env.HSMT_FILE_DOWNLOAD_CHUNK_SIZE, 100),
  hsmtFileSelectionMode: toStringChoice(
    process.env.HSMT_FILE_SELECTION_MODE,
    ["legacy", "compare", "primary-yckt"],
    "primary-yckt"
  ),
  hsmtFileArchiveToolPath: trimValue(process.env.HSMT_FILE_ARCHIVE_TOOL_PATH, "7z"),
  hsmtFileArchiveExtractTimeoutMs: toPositiveInt(process.env.HSMT_FILE_ARCHIVE_EXTRACT_TIMEOUT_MS, 120000),
  hsmtFileHeadTimeoutMs: toPositiveInt(process.env.HSMT_FILE_HEAD_TIMEOUT_MS, 15000),
  hsmtFileRemoteInfoCache: toBoolean(process.env.HSMT_FILE_REMOTE_INFO_CACHE, true),
  hsmtYcktOcrEnabled: toBoolean(process.env.HSMT_YCKT_OCR_ENABLED, false),
  hsmtYcktOcrJobs: toPositiveInt(process.env.HSMT_YCKT_OCR_JOBS, 2),
  hsmtYcktOcrLanguages: trimValue(process.env.HSMT_YCKT_OCR_LANGUAGES, "vie"),
  hsmtYcktPythonPath: trimValue(process.env.HSMT_YCKT_PYTHON_PATH, "python"),
  hsmtYcktOcrExtraPaths: trimValue(process.env.HSMT_YCKT_OCR_EXTRA_PATHS),
  hsmtYcktTessdataPrefix: trimValue(process.env.HSMT_YCKT_TESSDATA_PREFIX || process.env.TESSDATA_PREFIX),
  hsmtYcktNativeFastPath: toBoolean(process.env.HSMT_YCKT_NATIVE_FAST_PATH, true),
  hsmtYcktNativePdfMinChars: toPositiveInt(process.env.HSMT_YCKT_NATIVE_PDF_MIN_CHARS, 200),
  hsmtYcktNativePdfCheckPages: toPositiveInt(process.env.HSMT_YCKT_NATIVE_PDF_CHECK_PAGES, 5),
  hsmtYcktOcrTimeoutMs: toPositiveInt(process.env.HSMT_YCKT_OCR_TIMEOUT_MS, 1200000),
  hsmtYcktSelectedPdfRetention: toStringChoice(
    process.env.HSMT_YCKT_SELECTED_PDF_RETENTION,
    ["keep_all", "ocr_completed_only", "delete_success"],
    "keep_all"
  )
};

const sqlServerName = parseSqlServerName(process.env.DB_SERVER, "localhost");

export const DB_CONFIG = {
  rawServer: sqlServerName.rawServer,
  server: sqlServerName.server,
  instanceName: sqlServerName.instanceName,
  port: toPositiveInt(process.env.DB_PORT, 1433),
  database: trimValue(process.env.DB_DATABASE, "InternDevV2"),
  user: trimValue(process.env.DB_USER),
  password: trimValue(process.env.DB_PASSWORD),
  encrypt: toBoolean(process.env.DB_ENCRYPT, false),
  trustServerCertificate: toBoolean(process.env.DB_TRUST_SERVER_CERTIFICATE, true),
  connectionTimeoutMs: toPositiveInt(process.env.DB_CONNECTION_TIMEOUT_MS, 30000),
  requestTimeoutMs: toPositiveInt(process.env.DB_REQUEST_TIMEOUT_MS, 120000),
  importChunkSize: toPositiveInt(process.env.DB_IMPORT_CHUNK_SIZE, 1000),
  schema: trimValue(process.env.DB_SCHEMA, "dbo")
};

export const LOG_CONFIG = {
  dbEnabled: toBoolean(process.env.LOG_DB_ENABLED, false),
  retentionDays: toPositiveInt(process.env.LOG_RETENTION_DAYS, 14),
  cleanup: {
    enabled: toBoolean(process.env.LOG_CLEANUP_SCHEDULER_ENABLED, false),
    cron: trimValue(process.env.LOG_CLEANUP_CRON, "0 3 * * *"),
    timezone: trimValue(process.env.LOG_CLEANUP_TIMEZONE, "Asia/Ho_Chi_Minh"),
    runOnStart: toBoolean(process.env.LOG_CLEANUP_RUN_ON_START, false),
    pollMs: toPositiveInt(process.env.LOG_CLEANUP_POLL_MS, 30000),
    lockFile: trimValue(
      process.env.LOG_CLEANUP_LOCK_FILE,
      join(DATA_JSON_DIR, "00-scheduler", "log-cleanup.lock")
    ),
    lockStaleMs: toPositiveInt(process.env.LOG_CLEANUP_LOCK_STALE_MS, 86400000),
    dryRun: toBoolean(process.env.LOG_CLEANUP_DRY_RUN, false),
    dbEnabled: toBoolean(process.env.LOG_CLEANUP_DB_ENABLED, false)
  }
};

export const DATA_CLEANUP_CONFIG = {
  gzip: {
    enabled: toBoolean(process.env.DATA_CLEANUP_GZIP_ENABLED, true),
    dryRun: toBoolean(process.env.DATA_CLEANUP_GZIP_DRY_RUN, false)
  }
};

export const MICROSERVICES_CONFIG = {
  enabled: toBoolean(process.env.MICROSERVICES_ENABLED, false),
  serviceName: trimValue(process.env.SERVICE_NAME, "pipeline-local"),
  deploymentMode: trimValue(process.env.DEPLOYMENT_MODE, "local-scripts"),
  scheduler: {
    enabled: toBoolean(process.env.SCHEDULER_ENABLED, false),
    cron: trimValue(process.env.SCHEDULER_CRON, "0 1 * * *"),
    timezone: trimValue(process.env.SCHEDULER_TIMEZONE, "Asia/Ho_Chi_Minh"),
    command: trimValue(process.env.SCHEDULER_COMMAND, "npm run pipeline:full"),
    runOnStart: toBoolean(process.env.SCHEDULER_RUN_ON_START, false),
    pollMs: toPositiveInt(process.env.SCHEDULER_POLL_MS, 30000),
    lockFile: trimValue(
      process.env.SCHEDULER_LOCK_FILE,
      join(DATA_JSON_DIR, "00-scheduler", "active-run.lock")
    ),
    lockStaleMs: toPositiveInt(process.env.SCHEDULER_LOCK_STALE_MS, 86400000)
  },
  redis: {
    url: trimValue(process.env.REDIS_URL, "redis://localhost:6379/0"),
    keyPrefix: trimValue(process.env.REDIS_KEY_PREFIX, "msc:pipeline"),
    runtimeTokenKey: trimValue(process.env.REDIS_RUNTIME_TOKEN_KEY, "auth:runtime-token:current"),
    runtimeTokenTtlSeconds: toPositiveInt(process.env.REDIS_RUNTIME_TOKEN_TTL_SECONDS, 3600)
  },
  rabbitMq: {
    url: trimValue(process.env.RABBITMQ_URL, "amqp://guest:guest@localhost:5672"),
    exchange: trimValue(process.env.RABBITMQ_EXCHANGE, "msc.pipeline"),
    deadLetterExchange: trimValue(process.env.RABBITMQ_DLX, "msc.pipeline.dlx"),
    prefetch: rabbitMqPrefetch,
    connectAttempts: toPositiveInt(process.env.RABBITMQ_CONNECT_ATTEMPTS, 30),
    connectRetryDelayMs: toPositiveInt(process.env.RABBITMQ_CONNECT_RETRY_DELAY_MS, 2000),
    workerPrefetch: {
      detail: toPositiveInt(process.env.RABBITMQ_PREFETCH_DETAIL, rabbitMqPrefetch),
      contractorResult: toPositiveInt(process.env.RABBITMQ_PREFETCH_CONTRACTOR_RESULT, rabbitMqPrefetch),
      hoso: toPositiveInt(process.env.RABBITMQ_PREFETCH_HOSO, rabbitMqPrefetch),
      hsmt: toPositiveInt(process.env.RABBITMQ_PREFETCH_HSMT, 1),
      hsmtOcr: toPositiveInt(process.env.RABBITMQ_PREFETCH_HSMT_OCR, 1)
    },
    queues: {
      bulkScanTasks: trimValue(process.env.QUEUE_BULK_SCAN_TASKS, "bulk-scan-tasks"),
      detailTasks: trimValue(process.env.QUEUE_DETAIL_TASKS, "detail-tasks"),
      contractorResultTasks: trimValue(process.env.QUEUE_CONTRACTOR_RESULT_TASKS, "contractor-result-tasks"),
      hosoTasks: trimValue(process.env.QUEUE_HOSO_TASKS, "hoso-tasks"),
      hsmtTasks: trimValue(process.env.QUEUE_HSMT_TASKS, "hsmt-tasks"),
      hsmtExtractTasks: trimValue(process.env.QUEUE_HSMT_EXTRACT_TASKS, "hsmt-extract-tasks"),
      hsmtFileDownloadTasks: trimValue(process.env.QUEUE_HSMT_FILE_DOWNLOAD_TASKS, "hsmt-file-download-tasks"),
      hsmtOcrTasks: trimValue(process.env.QUEUE_HSMT_OCR_TASKS, "hsmt-ocr-tasks"),
      mappingTasks: trimValue(process.env.QUEUE_MAPPING_TASKS, "mapping-tasks"),
      dbImportTasks: trimValue(process.env.QUEUE_DB_IMPORT_TASKS, "db-import-tasks"),
      deadLetter: trimValue(process.env.QUEUE_DEAD_LETTER, "dead-letter-queue")
    }
  },
  streaming: {
    runId: trimValue(process.env.STREAMING_RUN_ID, ""),
    publishPageBatchSize: toPositiveInt(process.env.STREAMING_PUBLISH_PAGE_BATCH_SIZE, 2),
    detailHsmtBatchSize: toPositiveInt(process.env.STREAMING_DETAIL_HSMT_BATCH_SIZE, 100),
    workerStopOnDone: toBoolean(process.env.STREAMING_WORKER_STOP_ON_DONE, true),
    purgeQueuesOnStart: toBoolean(process.env.STREAMING_PURGE_QUEUES_ON_START, true)
  },
  objectStorage: {
    provider: trimValue(process.env.OBJECT_STORAGE_PROVIDER, "local"),
    endpoint: trimValue(process.env.OBJECT_STORAGE_ENDPOINT, "http://localhost:9000"),
    region: trimValue(process.env.OBJECT_STORAGE_REGION, "ap-southeast-1"),
    bucket: trimValue(process.env.OBJECT_STORAGE_BUCKET, "msc-pipeline"),
    keyPrefix: trimValue(process.env.OBJECT_STORAGE_KEY_PREFIX, ""),
    forcePathStyle: toBoolean(process.env.OBJECT_STORAGE_FORCE_PATH_STYLE, true),
    accessKeyId: trimValue(process.env.OBJECT_STORAGE_ACCESS_KEY_ID),
    secretAccessKey: trimValue(process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY)
  },
  proxyManager: {
    enabled: toBoolean(process.env.PROXY_MANAGER_ENABLED, false),
    mode: trimValue(process.env.PROXY_MANAGER_MODE, "local-pool"),
    url: trimValue(process.env.PROXY_MANAGER_URL, "http://localhost:18080"),
    leaseTtlMs: toPositiveInt(process.env.PROXY_MANAGER_LEASE_TTL_MS, 300000),
    requestTimeoutMs: toPositiveInt(process.env.PROXY_MANAGER_REQUEST_TIMEOUT_MS, 10000),
    cooldownMs: toPositiveInt(process.env.PROXY_MANAGER_DEFAULT_COOLDOWN_MS, 180000),
    failureThreshold: toPositiveInt(process.env.PROXY_MANAGER_FAILURE_THRESHOLD, 2),
    endpointQuotaKeys: toCsvList(process.env.PROXY_MANAGER_ENDPOINT_QUOTA_KEYS, "smart-search,detail,contract-po,hsmt,file-download"),
    directFlowKeys: toCsvList(process.env.PROXY_DIRECT_FLOW_KEYS, "auth,smart-search,hsmt,file-download"),
    flowPools: {
      "smart-search": toCsvList(process.env.PROXY_POOL_SMART_SEARCH, process.env.PROXY_POOL),
      detail: toCsvList(process.env.PROXY_POOL_DETAIL, process.env.PROXY_POOL),
      "contractor-result": toCsvList(process.env.PROXY_POOL_CONTRACTOR_RESULT, process.env.PROXY_POOL_DETAIL || process.env.PROXY_POOL),
      "contract-po": toCsvList(process.env.PROXY_POOL_CONTRACT_PO, process.env.PROXY_POOL),
      hsmt: toCsvList(process.env.PROXY_POOL_HSMT, process.env.PROXY_POOL),
      "file-download": toCsvList(process.env.PROXY_POOL_FILE_DOWNLOAD, process.env.PROXY_POOL)
    }
  }
};

export const OUTPUT_PATHS = {
  authDir: join(DATA_JSON_DIR, "01-auth"),
  smartSearchDir: join(DATA_JSON_DIR, "02-smart-search"),
  gzipDir: join(DATA_JSON_DIR, "02-smart-search", "gzip"),
  smartSearchRawDir: join(DATA_JSON_DIR, "02-smart-search", "raw"),
  smartSearchRawOutputFile: join(DATA_JSON_DIR, "02-smart-search", "raw", "smart-search-pages.raw.ndjson"),
  smartSearchCleanDir: join(DATA_JSON_DIR, "02-smart-search", "clean"),
  detailGzipDir: join(DATA_JSON_DIR, "03-detail", "gzip"),
  detailRawDir: join(DATA_JSON_DIR, "03-detail", "raw"),
  contractorResultGzipDir: join(DATA_JSON_DIR, "03-detail", "contractor-result", "gzip"),
  contractorResultRawDir: join(DATA_JSON_DIR, "03-detail", "contractor-result", "raw"),
  contractPoDir: join(DATA_JSON_DIR, "04-ho-so"),
  contractPoSearchGzipDir: join(DATA_JSON_DIR, "02-smart-search", "contract-search", "gzip"),
  contractPoSearchRawDir: join(DATA_JSON_DIR, "02-smart-search", "contract-search", "raw"),
  contractPoSearchCleanDir: join(DATA_JSON_DIR, "02-smart-search", "contract-search", "clean"),
  contractPoListSourceGzipDir: join(DATA_JSON_DIR, "02-smart-search", "contract-list", "gzip"),
  contractPoListSourceRawDir: join(DATA_JSON_DIR, "02-smart-search", "contract-list", "raw"),
  contractPoListSourceCleanDir: join(DATA_JSON_DIR, "02-smart-search", "contract-list", "clean"),
  contractPoListGzipDir: join(DATA_JSON_DIR, "04-ho-so", "list", "gzip"),
  contractPoListRawDir: join(DATA_JSON_DIR, "04-ho-so", "list", "raw"),
  contractPoListCleanDir: join(DATA_JSON_DIR, "04-ho-so", "list", "clean"),
  contractPoDetailGzipDir: join(DATA_JSON_DIR, "04-ho-so", "detail", "gzip"),
  contractPoDetailRawDir: join(DATA_JSON_DIR, "04-ho-so", "detail", "raw"),
  contractPoDetailCleanDir: join(DATA_JSON_DIR, "04-ho-so", "detail", "clean"),
  hsmtDir: join(DATA_JSON_DIR, "05-hsmt"),
  hsmtGzipDir: join(DATA_JSON_DIR, "05-hsmt", "gzip"),
  hsmtRawDir: join(DATA_JSON_DIR, "05-hsmt", "raw"),
  hsmtCleanDir: join(DATA_JSON_DIR, "05-hsmt", "clean"),
  hsmtExtractedDir: join(DATA_JSON_DIR, "05-hsmt", "extracted"),
  hsmtFileDir: join(DATA_JSON_DIR, "05-hsmt", "files"),
  hsmtFileDownloadDir: join(DATA_JSON_DIR, "05-hsmt", "files", "download"),
  hsmtFileSelectionDir: join(DATA_JSON_DIR, "05-hsmt", "files", "selection"),
  hsmtFileCacheDir: join(DATA_JSON_DIR, "05-hsmt", "files", "cache"),
  hsmtFileSelectedSourceDir: join(DATA_JSON_DIR, "05-hsmt", "files", "selected-source"),
  hsmtFileSelectedPdfDir: join(DATA_JSON_DIR, "05-hsmt", "files", "selected-pdf"),
  hsmtFileTmpDir: join(DATA_JSON_DIR, "05-hsmt", "files", "tmp"),
  hsmtFileChunkDir: join(DATA_JSON_DIR, "05-hsmt", "files", "chunks"),
  hsmtFileChunkOutputFile: join(DATA_JSON_DIR, "05-hsmt", "files", "chunks", "technical-requirement-file-chunks.ndjson"),
  hsmtYcktOcrDir: join(DATA_JSON_DIR, "05-hsmt", "ocr"),
  hsmtYcktOcrPdfDir: join(DATA_JSON_DIR, "05-hsmt", "ocr-pdf"),
  hsmtYcktOcrResultsFile: join(DATA_JSON_DIR, "05-hsmt", "ocr", "hsmt-yckt-ocr-results.ndjson"),
  hsmtYcktOcrFailuresFile: join(DATA_JSON_DIR, "05-hsmt", "ocr", "hsmt-yckt-ocr-failures.ndjson"),
  hsmtYcktOcrSkipsFile: join(DATA_JSON_DIR, "05-hsmt", "ocr", "hsmt-yckt-ocr-skips.ndjson"),
  hsmtYcktOcrJournalFile: join(DATA_JSON_DIR, "05-hsmt", "ocr", "hsmt-yckt-ocr-journal.ndjson"),
  hsmtYcktOcrSummaryFile: join(DATA_JSON_DIR, "05-hsmt", "ocr", "hsmt-yckt-ocr-summary.json"),
  logDir: DATA_LOG_DIR,
  byBidFormDir: join(DATA_JSON_DIR, "02-smart-search", "clean", "detail-input"),
  runtimeTokenFile: join(DATA_JSON_DIR, "01-auth", "runtime-token.json"),
  filteredOutputFile: join(DATA_JSON_DIR, "02-smart-search", "clean", "filtered.ndjson")
};
