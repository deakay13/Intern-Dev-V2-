import assert from "node:assert/strict";
import { test } from "node:test";
import { MICROSERVICES_CONFIG } from "../src/config/appConfig.js";
import {
  closeProxyAgents,
  proxyRoutingSummary,
  recordProxyFailure,
  recordProxySuccess,
  resolveProxyRoute
} from "../src/microservices/localProxyRouter.js";

test("local proxy router keeps configured direct flows on the machine IP", async (t) => {
  const previous = {
    enabled: MICROSERVICES_CONFIG.proxyManager.enabled,
    mode: MICROSERVICES_CONFIG.proxyManager.mode,
    directFlowKeys: [...MICROSERVICES_CONFIG.proxyManager.directFlowKeys],
    flowPools: Object.fromEntries(
      Object.entries(MICROSERVICES_CONFIG.proxyManager.flowPools).map(([key, value]) => [key, [...value]])
    )
  };
  t.after(async () => {
    MICROSERVICES_CONFIG.proxyManager.enabled = previous.enabled;
    MICROSERVICES_CONFIG.proxyManager.mode = previous.mode;
    MICROSERVICES_CONFIG.proxyManager.directFlowKeys = previous.directFlowKeys;
    MICROSERVICES_CONFIG.proxyManager.flowPools = previous.flowPools;
    await closeProxyAgents();
  });

  MICROSERVICES_CONFIG.proxyManager.enabled = true;
  MICROSERVICES_CONFIG.proxyManager.mode = "local-pool";
  MICROSERVICES_CONFIG.proxyManager.directFlowKeys = ["smart-search"];
  MICROSERVICES_CONFIG.proxyManager.flowPools = {
    ...MICROSERVICES_CONFIG.proxyManager.flowPools,
    "smart-search": ["http://127.0.0.1:8080"]
  };

  const route = resolveProxyRoute("smart-search");
  assert.equal(route.mode, "direct");
  assert.equal(route.proxyUrl, null);
});

test("local proxy router falls back to direct when a flow has no pool", () => {
  const route = resolveProxyRoute("unknown-flow");
  assert.equal(route.mode, "direct");
});

test("local proxy router rotates configured proxy pool and summarizes pool sizes", async (t) => {
  const previous = {
    enabled: MICROSERVICES_CONFIG.proxyManager.enabled,
    mode: MICROSERVICES_CONFIG.proxyManager.mode,
    directFlowKeys: [...MICROSERVICES_CONFIG.proxyManager.directFlowKeys],
    flowPools: Object.fromEntries(
      Object.entries(MICROSERVICES_CONFIG.proxyManager.flowPools).map(([key, value]) => [key, [...value]])
    )
  };
  t.after(async () => {
    MICROSERVICES_CONFIG.proxyManager.enabled = previous.enabled;
    MICROSERVICES_CONFIG.proxyManager.mode = previous.mode;
    MICROSERVICES_CONFIG.proxyManager.directFlowKeys = previous.directFlowKeys;
    MICROSERVICES_CONFIG.proxyManager.flowPools = previous.flowPools;
    await closeProxyAgents();
  });

  MICROSERVICES_CONFIG.proxyManager.enabled = true;
  MICROSERVICES_CONFIG.proxyManager.mode = "local-pool";
  MICROSERVICES_CONFIG.proxyManager.directFlowKeys = [];
  MICROSERVICES_CONFIG.proxyManager.flowPools = {
    ...MICROSERVICES_CONFIG.proxyManager.flowPools,
    detail: ["http://127.0.0.1:8080", "http://127.0.0.1:8081"]
  };

  const first = resolveProxyRoute(" detail ");
  const second = resolveProxyRoute("detail");
  const third = resolveProxyRoute("detail");

  assert.equal(first.mode, "proxy");
  assert.equal(first.proxyUrl, "http://127.0.0.1:8080");
  assert.equal(second.proxyUrl, "http://127.0.0.1:8081");
  assert.equal(third.proxyUrl, "http://127.0.0.1:8080");
  assert.equal(first.dispatcher, third.dispatcher);

  const summary = proxyRoutingSummary();
  assert.equal(summary.enabled, true);
  assert.equal(summary.flowPools.detail, 2);
});

test("local proxy router cools down failing proxies and skips them", async (t) => {
  const previous = {
    enabled: MICROSERVICES_CONFIG.proxyManager.enabled,
    mode: MICROSERVICES_CONFIG.proxyManager.mode,
    cooldownMs: MICROSERVICES_CONFIG.proxyManager.cooldownMs,
    failureThreshold: MICROSERVICES_CONFIG.proxyManager.failureThreshold,
    directFlowKeys: [...MICROSERVICES_CONFIG.proxyManager.directFlowKeys],
    flowPools: Object.fromEntries(
      Object.entries(MICROSERVICES_CONFIG.proxyManager.flowPools).map(([key, value]) => [key, [...value]])
    )
  };
  t.after(async () => {
    MICROSERVICES_CONFIG.proxyManager.enabled = previous.enabled;
    MICROSERVICES_CONFIG.proxyManager.mode = previous.mode;
    MICROSERVICES_CONFIG.proxyManager.cooldownMs = previous.cooldownMs;
    MICROSERVICES_CONFIG.proxyManager.failureThreshold = previous.failureThreshold;
    MICROSERVICES_CONFIG.proxyManager.directFlowKeys = previous.directFlowKeys;
    MICROSERVICES_CONFIG.proxyManager.flowPools = previous.flowPools;
    await closeProxyAgents();
  });

  MICROSERVICES_CONFIG.proxyManager.enabled = true;
  MICROSERVICES_CONFIG.proxyManager.mode = "local-pool";
  MICROSERVICES_CONFIG.proxyManager.cooldownMs = 60000;
  MICROSERVICES_CONFIG.proxyManager.failureThreshold = 2;
  MICROSERVICES_CONFIG.proxyManager.directFlowKeys = [];
  MICROSERVICES_CONFIG.proxyManager.flowPools = {
    ...MICROSERVICES_CONFIG.proxyManager.flowPools,
    detail: ["http://127.0.0.1:8080", "http://127.0.0.1:8081"]
  };

  const first = resolveProxyRoute("detail");
  recordProxyFailure(first, { code: "ETIMEDOUT", retryable: true });
  recordProxyFailure(first, { code: "ETIMEDOUT", retryable: true });

  const second = resolveProxyRoute("detail");
  const third = resolveProxyRoute("detail");

  assert.equal(second.proxyUrl, "http://127.0.0.1:8081");
  assert.equal(third.proxyUrl, "http://127.0.0.1:8081");
  assert.equal(proxyRoutingSummary().coolingDown.length, 1);

  recordProxySuccess(first);
  const fourth = resolveProxyRoute("detail");
  assert.equal(fourth.proxyUrl, "http://127.0.0.1:8080");
});
