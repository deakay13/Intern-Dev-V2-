import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { test } from "node:test";
import zlib from "node:zlib";
import {
  assertGzipResponse,
  isGzipContentEncoding,
  isRetryableNetworkError,
  normalizeNonGzipJsonResponse,
  normalizeRequestError,
  requestGzipToFile,
  runWithAdaptiveConcurrency
} from "../src/scan/gzipSupport.js";

test("accepts only responses marked with gzip content encoding", () => {
  assert.equal(isGzipContentEncoding("gzip"), true);
  assert.equal(isGzipContentEncoding("br"), false);

  assert.doesNotThrow(() => assertGzipResponse({
    headers: { "content-encoding": "gzip" },
    statusCode: 200,
    decodedBuffer: Buffer.from("{}")
  }, "test gzip"));

  assert.throws(() => assertGzipResponse({
    headers: { "content-encoding": "text/html" },
    statusCode: 200,
    decodedBuffer: Buffer.from("<!DOCTYPE html>")
  }, "test html"), (error) => {
    assert.equal(error.code, "ENON_GZIP_RESPONSE");
    assert.equal(error.retryable, true);
    assert.equal(error.responsePreview, "<!DOCTYPE html>");
    return true;
  });
});

test("normalizes non-gzip JSON responses into gzip buffers", () => {
  const response = {
    headers: { "content-type": "application/json" },
    statusCode: 200,
    buffer: Buffer.from(JSON.stringify({ ok: true }))
  };

  assert.equal(normalizeNonGzipJsonResponse(response, "json response"), true);
  assert.equal(response.headers["content-encoding"], "gzip");
  assert.equal(response.headers["x-original-content-encoding"], "none");
  assert.equal(response.normalizedFromNonGzipJson, true);
  assert.deepEqual(JSON.parse(zlib.gunzipSync(response.buffer).toString("utf-8")), { ok: true });
});

test("keeps non-json non-gzip responses retryable instead of gzipping error pages", () => {
  assert.throws(() => normalizeNonGzipJsonResponse({
    headers: { "content-type": "text/html" },
    statusCode: 200,
    buffer: Buffer.from("<!DOCTYPE html>")
  }, "html response"), (error) => {
    assert.equal(error.code, "ENON_GZIP_RESPONSE");
    assert.equal(error.retryable, true);
    assert.equal(error.responsePreview, "<!DOCTYPE html>");
    return true;
  });
});

test("requestGzipToFile writes gzip when a successful endpoint returns JSON without gzip", async () => {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ normalized: true, path: request.url }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "gzip-support-"));
  const outputFile = path.join(tempDir, "response.gz");
  try {
    const { port } = server.address();
    const result = await requestGzipToFile(
      `http://127.0.0.1:${port}/json`,
      { method: "POST", headers: {}, timeoutMs: 5000 },
      "{}",
      outputFile,
      "json endpoint"
    );

    assert.equal(result.normalizedFromNonGzipJson, true);
    assert.equal(result.contentEncoding, "gzip");
    assert.deepEqual(JSON.parse(zlib.gunzipSync(await fs.readFile(outputFile)).toString("utf-8")), {
      normalized: true,
      path: "/json"
    });
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("marks transient proxy socket errors as retryable network errors", () => {
  assert.equal(isRetryableNetworkError({ code: "UND_ERR_SOCKET" }), true);
  assert.equal(isRetryableNetworkError({ code: "ECONNRESET" }), true);
  assert.equal(isRetryableNetworkError({ code: "UND_ERR_ABORTED" }), false);
});

test("normalizes timeout errors without mutating getter-only error codes", () => {
  const timeoutError = new Error("headers timed out");
  Object.defineProperty(timeoutError, "code", {
    enumerable: true,
    get() {
      return "UND_ERR_HEADERS_TIMEOUT";
    }
  });

  const normalized = normalizeRequestError(timeoutError, 60000);

  assert.notEqual(normalized, timeoutError);
  assert.equal(normalized.code, "ETIMEDOUT");
  assert.equal(normalized.message, "Request timed out after 60000ms.");
  assert.equal(normalized.retryable, true);
  assert.equal(normalized.cause, timeoutError);
});

test("adaptive concurrency increases after stable successes and decreases after failures", async () => {
  let active = 0;
  let maxActive = 0;
  const adjustments = [];

  const results = await runWithAdaptiveConcurrency(
    [1, 2, 3, 4, 5, 6],
    3,
    async (item) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await wait(5);
      active -= 1;
      return { item };
    },
    {
      initialConcurrency: 1,
      stableSuccesses: 1,
      onAdjustment: (event) => adjustments.push(event)
    }
  );

  assert.equal(results.length, 6);
  assert.equal(maxActive, 3);
  assert.equal(adjustments.some((event) => event.type === "increase"), true);

  const failureAdjustments = [];
  await runWithAdaptiveConcurrency(
    [1, 2, 3],
    3,
    async (item) => ({ failed: item === 1 }),
    {
      initialConcurrency: 3,
      shortCooldownMs: 0,
      onAdjustment: (event) => failureAdjustments.push(event)
    }
  );

  assert.equal(failureAdjustments.some((event) => event.type === "decrease"), true);
});
