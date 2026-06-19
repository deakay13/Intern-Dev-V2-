import assert from "node:assert/strict";
import { test } from "node:test";
import {
  connectRabbitMq,
  isRetryableRabbitMqConnectionError
} from "../src/microservices/rabbitMqClient.js";

test("isRetryableRabbitMqConnectionError accepts transient connection failures only", () => {
  assert.equal(isRetryableRabbitMqConnectionError({ code: "ECONNREFUSED" }), true);
  assert.equal(isRetryableRabbitMqConnectionError({ code: "ETIMEDOUT" }), true);
  assert.equal(isRetryableRabbitMqConnectionError({ code: "ACCESS_REFUSED" }), false);
  assert.equal(isRetryableRabbitMqConnectionError(new Error("boom")), false);
});

test("connectRabbitMq retries transient startup failures before creating a channel", async () => {
  let attempts = 0;
  const waitCalls = [];
  const channel = {
    prefetchValue: null,
    async prefetch(value) {
      this.prefetchValue = value;
    }
  };
  const connection = {
    async createChannel() {
      return channel;
    }
  };
  const amqpClient = {
    async connect() {
      attempts += 1;
      if (attempts < 3) {
        const error = new Error("not ready");
        error.code = "ECONNREFUSED";
        throw error;
      }
      return connection;
    }
  };

  const result = await connectRabbitMq({
    url: "amqp://localhost",
    prefetch: 7,
    attempts: 3,
    retryDelayMs: 25,
    amqpClient,
    wait: async (ms) => waitCalls.push(ms)
  });

  assert.equal(result.connection, connection);
  assert.equal(result.channel, channel);
  assert.equal(attempts, 3);
  assert.deepEqual(waitCalls, [25, 25]);
  assert.equal(channel.prefetchValue, 7);
});

test("connectRabbitMq does not retry non-transient connection errors", async () => {
  let attempts = 0;
  const amqpClient = {
    async connect() {
      attempts += 1;
      const error = new Error("bad credentials");
      error.code = "ACCESS_REFUSED";
      throw error;
    }
  };

  await assert.rejects(
    () => connectRabbitMq({
      url: "amqp://localhost",
      attempts: 5,
      amqpClient,
      wait: async () => {}
    }),
    /bad credentials/
  );
  assert.equal(attempts, 1);
});
