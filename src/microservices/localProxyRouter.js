import { ProxyAgent } from "undici";
import { MICROSERVICES_CONFIG } from "../config/appConfig.js";

const proxyAgents = new Map();
const flowCounters = new Map();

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

function nextProxy(flowKey, pool) {
  const current = flowCounters.get(flowKey) ?? 0;
  flowCounters.set(flowKey, current + 1);
  return pool[current % pool.length];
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
  return {
    flowKey: normalizedFlowKey,
    mode: "proxy",
    proxyUrl,
    dispatcher: getProxyAgent(proxyUrl)
  };
}

export function proxyRoutingSummary() {
  const manager = MICROSERVICES_CONFIG.proxyManager;
  return {
    enabled: manager.enabled,
    mode: manager.mode,
    directFlowKeys: [...manager.directFlowKeys],
    flowPools: Object.fromEntries(
      Object.entries(manager.flowPools).map(([flowKey, pool]) => [flowKey, pool.length])
    )
  };
}

export async function closeProxyAgents() {
  const agents = [...proxyAgents.values()];
  proxyAgents.clear();
  flowCounters.clear();
  await Promise.all(agents.map((agent) => agent.close?.().catch(() => {})));
}
