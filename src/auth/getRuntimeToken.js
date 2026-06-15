import fs from "fs/promises";
import { dirname } from "path";
import { fileURLToPath } from "url";
import {
  OUTPUT_PATHS,
  PORTAL_ORIGIN,
  PORTAL_PAGE_URL,
  SMART_SEARCH_URL
} from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";

const DEFAULT_OUTPUT_FILE = OUTPUT_PATHS.runtimeTokenFile;

const DEFAULT_HEADERS = {
  accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "accept-language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
  "cache-control": "no-cache",
  pragma: "no-cache",
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
};

function splitSetCookieHeader(value) {
  if (!value) {
    return [];
  }

  return value.split(/,(?=\s*[^;,=\s]+=[^;,]+)/g).map((item) => item.trim()).filter(Boolean);
}

function getSetCookieHeaders(headers) {
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }

  return splitSetCookieHeader(headers.get("set-cookie"));
}

function buildCookieHeader(setCookieHeaders) {
  return setCookieHeaders
    .map((cookie) => cookie.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

export function extractLiferayAuthToken(html) {
  if (typeof html !== "string") {
    return null;
  }

  const quotedMatch = html.match(/Liferay\.authToken\s*=\s*['"]([^'"]+)['"]/);
  if (quotedMatch?.[1]) {
    return quotedMatch[1];
  }

  const configMatch = html.match(/authToken\s*:\s*['"]([^'"]+)['"]/);
  return configMatch?.[1] ?? null;
}

export function buildSearchEndpoint(token, searchUrl = SMART_SEARCH_URL) {
  const url = new URL(searchUrl);
  url.searchParams.set("token", token ?? "");
  return url.toString();
}

export async function getRuntimeToken(options = {}) {
  const pageUrl = options.pageUrl ?? PORTAL_PAGE_URL;
  const searchUrl = options.searchUrl ?? SMART_SEARCH_URL;
  const fetchFn = options.fetchFn ?? fetch;

  const response = await fetchFn(pageUrl, {
    method: "GET",
    headers: DEFAULT_HEADERS,
    redirect: "follow"
  });

  if (!response.ok) {
    throw new Error(`Cannot load portal page. Status ${response.status}.`);
  }

  const html = await response.text();
  const token = extractLiferayAuthToken(html);
  if (!token) {
    throw new Error("Cannot find Liferay.authToken in portal page HTML.");
  }

  const setCookie = getSetCookieHeaders(response.headers);
  const cookie = buildCookieHeader(setCookie);

  return {
    capturedAt: new Date().toISOString(),
    pageUrl,
    token,
    endpoint: buildSearchEndpoint(token, searchUrl),
    headers: {
      accept: "application/json, text/plain, */*",
      "accept-language": DEFAULT_HEADERS["accept-language"],
      "content-type": "application/json",
      origin: PORTAL_ORIGIN,
      referer: pageUrl,
      "user-agent": DEFAULT_HEADERS["user-agent"],
      ...(cookie ? { cookie } : {})
    },
    cookies: setCookie
  };
}

async function writeJson(filePath, value) {
  await fs.mkdir(dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf-8");
}

function summarizeEndpoint(endpoint) {
  const url = new URL(endpoint);
  return {
    origin: url.origin,
    path: url.pathname,
    hasToken: url.searchParams.has("token")
  };
}

export async function saveRuntimeToken(outputFile = DEFAULT_OUTPUT_FILE) {
  const logger = await createJobLogFile("auth-token", FLOW_LOG_CONTEXTS.authToken);
  const startedAt = logger.startedAt;

  await logger.info("auth token started", {
    pageUrl: PORTAL_PAGE_URL,
    outputFile
  });

  try {
    const result = await getRuntimeToken();
    await writeJson(outputFile, result);
    const speed = durationSummary(startedAt);
    const summary = {
      logFile: logger.filePath,
      outputFile,
      endpoint: summarizeEndpoint(result.endpoint),
      tokenLength: result.token?.length ?? 0,
      hasCookie: Boolean(result.headers?.cookie),
      cookieCount: Array.isArray(result.cookies) ? result.cookies.length : 0,
      speed
    };
    await logger.info("auth token finished", summary);
    await writeJobResult(logger, "success", summary);
    return { ...result, logFile: logger.filePath, outputFile, speed };
  } catch (error) {
    const speed = durationSummary(startedAt);
    await logger.error("auth token failed", {
      ...speed,
      error: errorSummary(error)
    });
    await writeJobResult(logger, "failed", {
      ...speed,
      error: errorSummary(error)
    });
    throw error;
  }
}

function isExecutedDirectly() {
  return process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
}

if (isExecutedDirectly()) {
  try {
    const result = await saveRuntimeToken();
    console.log(`Runtime token: ${result.token}`);
    console.log(`Endpoint: ${result.endpoint}`);
    console.log(`Saved: ${result.outputFile}`);
    console.log(`Log: ${result.logFile}`);
  } catch (error) {
    process.exitCode = 1;
    console.error(`Get runtime token failed: ${error.message}`);
  }
}
