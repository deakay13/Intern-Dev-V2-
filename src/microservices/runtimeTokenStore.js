import { createClient } from "redis";
import { MICROSERVICES_CONFIG, OUTPUT_PATHS } from "../config/appConfig.js";
import { readJsonFile } from "../scan/gzipSupport.js";

function runtimeTokenRedisKey() {
  const prefix = MICROSERVICES_CONFIG.redis.keyPrefix;
  const key = MICROSERVICES_CONFIG.redis.runtimeTokenKey;
  return prefix ? `${prefix}:${key}` : key;
}

export async function withRedisClient(callback) {
  const client = createClient({ url: MICROSERVICES_CONFIG.redis.url });
  client.on("error", (error) => {
    console.warn(`Redis client error: ${error.message}`);
  });
  await client.connect();
  try {
    return await callback(client);
  } finally {
    await client.quit();
  }
}

export async function writeRuntimeTokenToRedis(runtime) {
  const key = runtimeTokenRedisKey();
  const ttl = MICROSERVICES_CONFIG.redis.runtimeTokenTtlSeconds;
  await withRedisClient((client) =>
    client.setEx(key, ttl, JSON.stringify(runtime))
  );
  return { key, ttlSeconds: ttl };
}

export async function readRuntimeTokenFromRedis({ fallbackToFile = true } = {}) {
  const key = runtimeTokenRedisKey();
  try {
    const value = await withRedisClient((client) => client.get(key));
    if (value) {
      return { runtime: JSON.parse(value), source: "redis", key };
    }
  } catch (error) {
    if (!fallbackToFile) {
      throw error;
    }
    console.warn(`Cannot read runtime token from Redis; falling back to file. ${error.message}`);
  }

  if (!fallbackToFile) {
    throw new Error(`Runtime token is missing in Redis key ${key}.`);
  }

  return {
    runtime: await readJsonFile(OUTPUT_PATHS.runtimeTokenFile),
    source: "file",
    key
  };
}
