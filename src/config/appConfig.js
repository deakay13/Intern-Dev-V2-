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

export const SCAN_CONFIG = {
  pageStart: toInt(process.env.PAGE_START, 0),
  pageEnd: toInt(process.env.PAGE_END, 199),
  pageSize: toPositiveInt(process.env.PAGE_SIZE, 50),
  concurrency: toPositiveInt(process.env.CONCURRENCY, 10),
  requestTimeoutMs: toPositiveInt(process.env.REQUEST_TIMEOUT_MS, 30000),
  retryDelayMs: toPositiveInt(process.env.RETRY_DELAY_MS, 30000),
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
  detailMaxAttempts: toPositiveInt(process.env.DETAIL_MAX_ATTEMPTS, 12),
  detailCooldownMs: toPositiveInt(process.env.DETAIL_COOLDOWN_MS, 180000),
  detailCooldownEveryFailures: toPositiveInt(process.env.DETAIL_COOLDOWN_EVERY_FAILURES, 3),
  detailExtractChunkSize: toPositiveInt(process.env.DETAIL_EXTRACT_CHUNK_SIZE, 500),
  detailEnabledBidForms: (process.env.DETAIL_ENABLED_BID_FORMS || "CGTT,CHCT,DTHC,DTRR,TVCN,KHAC,CGTTRG")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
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
  schema: trimValue(process.env.DB_SCHEMA, "dbo"),
  tables: {
    detailRaw: "ThongTinThauDetailRaw",
    detailRawStaging: "ThongTinThauDetailRawStaging",
    importRun: "ImportRun"
  }
};

export const OUTPUT_PATHS = {
  authDir: join(DATA_JSON_DIR, "auth"),
  gzipDir: join(DATA_JSON_DIR, "gzip"),
  detailGzipDir: join(DATA_JSON_DIR, "detail", "gzip"),
  detailExtractDir: join(DATA_JSON_DIR, "detail", "extracted"),
  logDir: DATA_LOG_DIR,
  byBidFormDir: join(DATA_JSON_DIR, "by-bidform"),
  runtimeTokenFile: join(DATA_JSON_DIR, "auth", "runtime-token.json"),
  legacyRuntimeTokenFile: join(DATA_JSON_DIR, "runtime-token.json"),
  filteredOutputFile: join(DATA_JSON_DIR, "filtered.json")
};
