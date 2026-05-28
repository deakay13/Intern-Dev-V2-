import dotenv from "dotenv";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = join(__dirname, "..", "..");
export const DATA_JSON_DIR = join(PROJECT_ROOT, "src", "data", "json");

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

export const PORTAL_ORIGIN = trimTrailingSlash(
  process.env.PORTAL_ORIGIN || "https://muasamcong.mpi.gov.vn"
);

export const PORTAL_PAGE_URL =
  process.env.PORTAL_PAGE_URL ||
  `${PORTAL_ORIGIN}/web/guest/contractor-selection?render=index`;

export const SMART_SEARCH_URL =
  process.env.SMART_SEARCH_URL ||
  `${PORTAL_ORIGIN}/o/egp-portal-contractor-selection-v2/services/smart/search`;

export const SCAN_CONFIG = {
  pageStart: toInt(process.env.PAGE_START, 0),
  pageEnd: toInt(process.env.PAGE_END, 199),
  pageSize: toPositiveInt(process.env.PAGE_SIZE, 50),
  concurrency: toPositiveInt(process.env.CONCURRENCY, 10),
  requestTimeoutMs: toPositiveInt(process.env.REQUEST_TIMEOUT_MS, 30000),
  retryDelayMs: toPositiveInt(process.env.RETRY_DELAY_MS, 30000),
  forceRefresh: toBoolean(process.env.FORCE_REFRESH, true),
  mergeMode: process.env.MERGE_MODE || "incremental",
  keyword: process.env.SEARCH_KEYWORD || "",
  statusForNotify: process.env.STATUS_FOR_NOTIFY || "CNTTT",
  bidCloseDateTo: process.env.BID_CLOSE_DATE_TO || "2026-05-27T21:27:21.259Z"
};

export const OUTPUT_PATHS = {
  authDir: join(DATA_JSON_DIR, "auth"),
  gzipDir: join(DATA_JSON_DIR, "gzip"),
  byBidFormDir: join(DATA_JSON_DIR, "by-bidform"),
  runtimeTokenFile: join(DATA_JSON_DIR, "auth", "runtime-token.json"),
  legacyRuntimeTokenFile: join(DATA_JSON_DIR, "runtime-token.json"),
  filteredOutputFile: join(DATA_JSON_DIR, "filtered.json")
};
