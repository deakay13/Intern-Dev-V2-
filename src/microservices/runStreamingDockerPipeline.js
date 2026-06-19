import { spawn } from "node:child_process";

const COMPOSE = ["docker", "compose"];
const WORKER_SERVICES = [
  { key: "detail", service: "streaming-detail-worker-service" },
  { key: "contractorResult", service: "streaming-contractor-result-worker-service" },
  { key: "hoso", service: "streaming-hoso-worker-service" },
  { key: "hsmt", service: "streaming-hsmt-worker-service" }
];

const POST_STREAMING_SERVICES = [
  "hsmt-extract-service",
  "hsmt-files-service"
];

function runCommand(label, command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: process.cwd(),
      stdio: "inherit",
      shell: false
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${label} exited with code ${code}`));
    });
  });
}

function runCommandStatus(command, args) {
  return new Promise((resolve) => {
    let settled = false;
    const child = spawn(command, args, {
      cwd: process.cwd(),
      stdio: "ignore",
      shell: false
    });

    function finish(code) {
      if (settled) {
        return;
      }
      settled = true;
      resolve(code);
    }

    child.on("error", () => finish(1));
    child.on("exit", (code) => finish(code ?? 1));
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function spawnCommand(label, command, args) {
  const child = spawn(command, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    shell: false
  });
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${label} exited with code ${code}`));
    });
  });
  return { child, done };
}

function compose(label, args) {
  return runCommand(label, COMPOSE[0], [...COMPOSE.slice(1), ...args]);
}

function composeSpawn(label, args) {
  return spawnCommand(label, COMPOSE[0], [...COMPOSE.slice(1), ...args]);
}

function runService(service) {
  return compose(service, ["run", "--rm", service]);
}

function startService(service) {
  return composeSpawn(service, ["run", "--rm", service]);
}

export async function waitForCommandReady(label, runStatus, {
  attempts = 60,
  retryDelayMs = 1000,
  wait = delay
} = {}) {
  const maxAttempts = Math.max(1, Number(attempts) || 1);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const code = await runStatus();
    if (code === 0) {
      return { label, attempts: attempt };
    }
    if (attempt < maxAttempts) {
      await wait(retryDelayMs);
    }
  }
  throw new Error(`${label} did not become ready after ${maxAttempts} attempts`);
}

function waitForComposeService(label, service, commandArgs, options) {
  return waitForCommandReady(
    label,
    () => runCommandStatus(COMPOSE[0], [...COMPOSE.slice(1), "exec", "-T", service, ...commandArgs]),
    options
  );
}

export async function waitForComposeInfra(options = {}) {
  await waitForComposeService("rabbitmq", "rabbitmq", ["rabbitmq-diagnostics", "-q", "ping"], options);
  await waitForComposeService("redis", "redis", ["redis-cli", "ping"], options);
}

export async function main() {
  await compose("infra", ["up", "-d", "rabbitmq", "redis"]);
  await waitForComposeInfra();
  await runService("auth-redis-service");

  const workers = WORKER_SERVICES.map(({ key, service }) => ({
    key,
    service,
    ...startService(service)
  }));
  const workerByKey = Object.fromEntries(workers.map((worker) => [worker.key, worker]));
  const allWorkersDone = Promise.all(workers.map((worker) => worker.done));
  const hsmtWorkersDone = Promise.all([
    workerByKey.detail.done,
    workerByKey.hsmt.done
  ]);
  try {
    await runService("streaming-bulk-publisher-service");
    // HSMT extract/file download only depends on Detail -> HSMT. Contract PO
    // can keep draining in parallel because it writes a separate data tree.
    await Promise.race([hsmtWorkersDone, allWorkersDone]);
    for (const service of POST_STREAMING_SERVICES) {
      await runService(service);
    }
    await allWorkersDone;
  } catch (error) {
    for (const worker of workers) {
      if (!worker.child.killed) {
        worker.child.kill();
      }
    }
    throw error;
  }
}

if (process.argv[1]?.endsWith("runStreamingDockerPipeline.js")) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
