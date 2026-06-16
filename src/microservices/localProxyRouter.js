import { ProxyAgent } from "undici";
import { MICROSERVICES_CONFIG } from "../config/appConfig.js";

const proxyAgents = new Map();
const flowCounters = new Map();
const proxyHealth = new Map();

const RETRYABLE_PROXY_ERROR_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "UND_ERR_ABORTED",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET"
]);

function normalizeFlowKey(flowKey) {
  return String(flowKey || "").trim();
}

function isDirectFlow(flowKey) {
  return MICROSERVICES_CONFIG.proxyManager.directFlowKeys.includes(flowKey);
}

function getProxyPool(flowKey) {
  const pool = MICROSERVICES_CONFIG.proxyManager.flowPools[flowKey];
  return Array.isArray(pool) ? pool.filter(Boolean) : [];
}

function getProxyHealth(proxyUrl) {
  if (!proxyHealth.has(proxyUrl)) {
    proxyHealth.set(proxyUrl, {
      failures: 0,
      successes: 0,
      cooldownUntil: 0,
      lastErrorCode: null,
      lastFailureAt: null
    });
  }
  return proxyHealth.get(proxyUrl);
}

function isProxyCoolingDown(proxyUrl, now = Date.now()) {
  return getProxyHealth(proxyUrl).cooldownUntil > now;
}

function nextProxy(flowKey, pool) {
  const current = flowCounters.get(flowKey) ?? 0;
  const now = Date.now();
  for (let offset = 0; offset < pool.length; offset += 1) {
    const index = (current + offset) % pool.length;
    const proxyUrl = pool[index];
    if (!isProxyCoolingDown(proxyUrl, now)) {
      flowCounters.set(flowKey, index + 1);
      return proxyUrl;
    }
  }
  flowCounters.set(flowKey, current + 1);
  return null;
}

function getProxyAgent(proxyUrl) {
  if (!proxyAgents.has(proxyUrl)) {
    proxyAgents.set(proxyUrl, new ProxyAgent(proxyUrl));
  }
  return proxyAgents.get(proxyUrl);
}

export function resolveProxyRoute(flowKey) {
  const normalizedFlowKey = normalizeFlowKey(flowKey);
  const manager = MICROSERVICES_CONFIG.proxyManager;
  if (!manager.enabled || manager.mode !== "local-pool" || !normalizedFlowKey || isDirectFlow(normalizedFlowKey)) {
    return {
      flowKey: normalizedFlowKey,
      mode: "direct",
      proxyUrl: null,
      dispatcher: null
    };
  }

  const pool = getProxyPool(normalizedFlowKey);
  if (pool.length === 0) {
    return {
      flowKey: normalizedFlowKey,
      mode: "direct",
      proxyUrl: null,
      dispatcher: null
    };
  }

  const proxyUrl = nextProxy(normalizedFlowKey, pool);
  if (!proxyUrl) {
    return {
      flowKey: normalizedFlowKey,
      mode: "direct",
      proxyUrl: null,
      dispatcher: null,
      reason: "all-proxies-cooling-down"
    };
  }
  return {
    flowKey: normalizedFlowKey,
    mode: "proxy",
    proxyUrl,
    dispatcher: getProxyAgent(proxyUrl)
  };
}

function shouldCooldownProxy(error = {}) {
  const statusCode = Number(error.statusCode ?? 0);
  return error.retryable === true
    || RETRYABLE_PROXY_ERROR_CODES.has(error.code)
    || statusCode === 408
    || statusCode === 425
    || statusCode === 429
    || statusCode >= 500;
}

export function recordProxySuccess(route) {
  if (!route?.proxyUrl) {
    return null;
  }
  const state = getProxyHealth(route.proxyUrl);
  state.failures = 0;
  state.successes += 1;
  state.cooldownUntil = 0;
  state.lastErrorCode = null;
  return { ...state };
}

export function recordProxyFailure(route, error = {}) {
  if (!route?.proxyUrl || !shouldCooldownProxy(error)) {
    return null;
  }
  const manager = MICROSERVICES_CONFIG.proxyManager;
  const state = getProxyHealth(route.proxyUrl);
  state.failures += 1;
  state.lastErrorCode = error.code ?? error.name ?? String(error.statusCode ?? "ERROR");
  state.lastFailureAt = new Date().toISOString();
  if (state.failures >= manager.failureThreshold) {
    state.cooldownUntil = Date.now() + manager.cooldownMs;
  }
  return { ...state };
}

export function proxyRoutingSummary() {
  const manager = MICROSERVICES_CONFIG.proxyManager;
  return {
    enabled: manager.enabled,
    mode: manager.mode,
    cooldownMs: manager.cooldownMs,
    failureThreshold: manager.failureThreshold,
    directFlowKeys: [...manager.directFlowKeys],
    flowPools: Object.fromEntries(
      Object.entries(manager.flowPools).map(([flowKey, pool]) => [flowKey, pool.length])
    ),
    coolingDown: [...proxyHealth.entries()]
      .filter(([, state]) => state.cooldownUntil > Date.now())
      .map(([proxyUrl, state]) => ({
        proxyUrl,
        failures: state.failures,
        lastErrorCode: state.lastErrorCode,
        cooldownUntil: new Date(state.cooldownUntil).toISOString()
      }))
  };
}

export async function closeProxyAgents() {
  const agents = [...proxyAgents.values()];
  proxyAgents.clear();
  flowCounters.clear();
  proxyHealth.clear();
  await Promise.all(agents.map((agent) => agent.close?.().catch(() => {})));
}
