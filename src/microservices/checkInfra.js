import net from "net";
import { MICROSERVICES_CONFIG } from "../config/appConfig.js";

const DEFAULT_TIMEOUT_MS = 3000;

function endpointFromUrl(rawUrl, fallbackPort) {
  const url = new URL(rawUrl);
  return {
    host: url.hostname || "localhost",
    port: Number(url.port || fallbackPort)
  };
}

function checkTcpPort({ name, host, port, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const socket = net.createConnection({ host, port });
    const finish = (ok, error = null) => {
      socket.destroy();
      resolve({
        name,
        host,
        port,
        ok,
        durationMs: Date.now() - startedAt,
        error: error ? error.message : null
      });
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false, new Error(`Timed out after ${timeoutMs}ms`)));
    socket.once("error", (error) => finish(false, error));
  });
}

async function main() {
  const rabbitMq = endpointFromUrl(MICROSERVICES_CONFIG.rabbitMq.url, 5672);
  const redis = endpointFromUrl(MICROSERVICES_CONFIG.redis.url, 6379);
  const checks = await Promise.all([
    checkTcpPort({ name: "rabbitmq", ...rabbitMq }),
    checkTcpPort({ name: "redis", ...redis })
  ]);
  const ok = checks.every((check) => check.ok);
  console.log(JSON.stringify({
    ok,
    checks,
    rabbitMqManagementUrl: `http://${rabbitMq.host}:15672`
  }, null, 2));
  process.exitCode = ok ? 0 : 1;
}

main().catch((error) => {
  console.error(JSON.stringify({
    ok: false,
    error: error.message
  }, null, 2));
  process.exitCode = 1;
});
