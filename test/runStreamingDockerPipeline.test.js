import assert from "node:assert/strict";
import { test } from "node:test";
import { waitForCommandReady } from "../src/microservices/runStreamingDockerPipeline.js";

test("waitForCommandReady retries until command status succeeds", async () => {
  const waitCalls = [];
  let attempts = 0;

  const result = await waitForCommandReady(
    "rabbitmq",
    async () => {
      attempts += 1;
      return attempts < 3 ? 1 : 0;
    },
    {
      attempts: 5,
      retryDelayMs: 100,
      wait: async (ms) => waitCalls.push(ms)
    }
  );

  assert.deepEqual(result, { label: "rabbitmq", attempts: 3 });
  assert.deepEqual(waitCalls, [100, 100]);
});

test("waitForCommandReady fails after configured attempts", async () => {
  const waitCalls = [];

  await assert.rejects(
    () => waitForCommandReady(
      "redis",
      async () => 1,
      {
        attempts: 3,
        retryDelayMs: 50,
        wait: async (ms) => waitCalls.push(ms)
      }
    ),
    /redis did not become ready after 3 attempts/
  );

  assert.deepEqual(waitCalls, [50, 50]);
});
