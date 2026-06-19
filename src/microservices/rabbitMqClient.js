import amqp from "amqplib";
import { MICROSERVICES_CONFIG } from "../config/appConfig.js";

export const STREAMING_ROUTING_KEYS = Object.freeze({
  detail: "task.detail",
  contractorResult: "task.contractor-result",
  hoso: "task.hoso",
  hsmt: "task.hsmt",
  hsmtOcr: "task.hsmt-ocr"
});

export const STREAMING_QUEUE_BY_WORKER = Object.freeze({
  detail: MICROSERVICES_CONFIG.rabbitMq.queues.detailTasks,
  contractorResult: MICROSERVICES_CONFIG.rabbitMq.queues.contractorResultTasks,
  hoso: MICROSERVICES_CONFIG.rabbitMq.queues.hosoTasks,
  hsmt: MICROSERVICES_CONFIG.rabbitMq.queues.hsmtTasks,
  hsmtOcr: MICROSERVICES_CONFIG.rabbitMq.queues.hsmtOcrTasks
});

const RETRYABLE_RABBITMQ_CONNECT_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN"
]);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isRetryableRabbitMqConnectionError(error) {
  return RETRYABLE_RABBITMQ_CONNECT_CODES.has(error?.code);
}

export async function connectRabbitMq({
  url = MICROSERVICES_CONFIG.rabbitMq.url,
  prefetch = MICROSERVICES_CONFIG.rabbitMq.prefetch,
  attempts = MICROSERVICES_CONFIG.rabbitMq.connectAttempts,
  retryDelayMs = MICROSERVICES_CONFIG.rabbitMq.connectRetryDelayMs,
  amqpClient = amqp,
  wait = delay
} = {}) {
  const maxAttempts = Math.max(1, Number(attempts) || 1);
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let connection = null;
    try {
      connection = await amqpClient.connect(url);
      const channel = await connection.createChannel();
      await channel.prefetch(prefetch);
      return { connection, channel };
    } catch (error) {
      lastError = error;
      try {
        await connection?.close?.();
      } catch {
        // Preserve the original connection error.
      }
      if (attempt >= maxAttempts || !isRetryableRabbitMqConnectionError(error)) {
        throw error;
      }
      await wait(retryDelayMs);
    }
  }

  throw lastError;
}

export async function closeRabbitMq(connection, channel) {
  try {
    await channel?.close();
  } finally {
    await connection?.close();
  }
}

export async function assertStreamingTopology(channel) {
  const { exchange } = MICROSERVICES_CONFIG.rabbitMq;
  await channel.assertExchange(exchange, "direct", { durable: true });

  for (const [workerType, queueName] of Object.entries(STREAMING_QUEUE_BY_WORKER)) {
    await channel.assertQueue(queueName, { durable: true });
    await channel.bindQueue(queueName, exchange, STREAMING_ROUTING_KEYS[workerType]);
  }
}

export async function purgeStreamingQueues(channel) {
  for (const queueName of Object.values(STREAMING_QUEUE_BY_WORKER)) {
    await channel.purgeQueue(queueName);
  }
}

export function publishJsonTask(channel, routingKey, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  return channel.publish(
    MICROSERVICES_CONFIG.rabbitMq.exchange,
    routingKey,
    body,
    {
      contentType: "application/json",
      deliveryMode: 2,
      timestamp: Date.now()
    }
  );
}

export function parseJsonMessage(message) {
  if (!message) {
    return null;
  }
  return JSON.parse(message.content.toString("utf-8"));
}
