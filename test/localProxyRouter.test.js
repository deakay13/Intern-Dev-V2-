import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveProxyRoute } from "../src/microservices/localProxyRouter.js";

test("local proxy router keeps configured direct flows on the machine IP", () => {
  const route = resolveProxyRoute("smart-search");
  assert.equal(route.mode, "direct");
  assert.equal(route.proxyUrl, null);
});

test("local proxy router falls back to direct when a flow has no pool", () => {
  const route = resolveProxyRoute("unknown-flow");
  assert.equal(route.mode, "direct");
});
