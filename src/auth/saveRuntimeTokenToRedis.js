import { saveRuntimeToken } from "./getRuntimeToken.js";
import { writeRuntimeTokenToRedis } from "../microservices/runtimeTokenStore.js";
import { createTerminalProgress } from "../logging/terminalProgress.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";

async function main() {
  const logger = await createJobLogFile("auth-token-redis", FLOW_LOG_CONTEXTS.authToken);
  const startedAt = logger.startedAt;
  const progress = createTerminalProgress("[Luồng 1 auth]");
  try {
    await logger.info("auth token redis started");
    progress.update("capturing token...");
    const runtime = await saveRuntimeToken();
    progress.update("writing redis token...");
    const redis = await writeRuntimeTokenToRedis(runtime);
    const speed = durationSummary(startedAt);
    const summary = {
      logFile: logger.filePath,
      runtimeTokenFile: runtime.outputFile,
      redisKey: redis.key,
      ttlSeconds: redis.ttlSeconds,
      tokenLength: runtime.token?.length ?? 0,
      hasCookie: Boolean(runtime.headers?.cookie),
      speed
    };
    await logger.info("auth token redis finished", summary);
    await writeJobResult(logger, "success", summary);
    progress.finish(`done redisKey=${redis.key} ttl=${redis.ttlSeconds}s file=${runtime.outputFile}`);
  } catch (error) {
    const speed = durationSummary(startedAt);
    await logger.error("auth token redis failed", {
      ...speed,
      error: errorSummary(error)
    });
    await writeJobResult(logger, "failed", {
      ...speed,
      error: errorSummary(error)
    });
    progress.finish(`failed ${error.message}`);
    throw error;
  }
}

main().catch((error) => {
  console.error(`Save runtime token to Redis failed: ${error.message}`);
  process.exitCode = 1;
});
