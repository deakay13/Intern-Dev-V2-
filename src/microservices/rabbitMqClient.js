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

export async function connectRabbitMq() {
  const connection = await amqp.connect(MICROSERVICES_CONFIG.rabbitMq.url);
  const channel = await connection.createChannel();
  await channel.prefetch(MICROSERVICES_CONFIG.rabbitMq.prefetch);
  return { connection, channel };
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
