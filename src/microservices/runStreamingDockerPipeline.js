import { spawn } from "node:child_process";

const COMPOSE = ["docker", "compose"];
const WORKER_SERVICES = [
  "streaming-detail-worker-service",
  "streaming-contractor-result-worker-service",
  "streaming-hoso-worker-service",
  "streaming-hsmt-worker-service"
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

async function main() {
  await compose("infra", ["up", "-d", "rabbitmq", "redis"]);
  await runService("auth-redis-service");

  const workers = WORKER_SERVICES.map((service) => startService(service));
  try {
    await runService("streaming-bulk-publisher-service");
    await Promise.all(workers.map((worker) => worker.done));
    for (const service of POST_STREAMING_SERVICES) {
      await runService(service);
    }
  } catch (error) {
    for (const worker of workers) {
      if (!worker.child.killed) {
        worker.child.kill();
      }
    }
    throw error;
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
