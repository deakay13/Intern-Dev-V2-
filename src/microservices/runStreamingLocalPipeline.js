import { spawn } from "node:child_process";
import { SCAN_CONFIG } from "../config/appConfig.js";

const WORKER_SCRIPTS = [
  { key: "detail", script: "stream:worker:detail" },
  { key: "contractorResult", script: "stream:worker:contractor-result" },
  { key: "hoso", script: "stream:worker:hoso" },
  { key: "hsmt", script: "stream:worker:hsmt" }
];

const POST_STREAMING_SCRIPTS = [
  "scan:gzip:hsmt:extract",
  "scan:gzip:hsmt:files"
];

function runNpmScript(script, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn("npm", ["run", script, ...args], {
      cwd: process.cwd(),
      shell: true,
      stdio: "inherit"
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`npm run ${script} exited with code ${code}`));
    });
  });
}

function startNpmScript(script) {
  const child = spawn("npm", ["run", script], {
    cwd: process.cwd(),
    shell: true,
    stdio: "inherit"
  });
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`npm run ${script} exited with code ${code}`));
    });
  });
  return { child, done, script };
}

function stopWorkers(workers) {
  for (const worker of workers) {
    if (!worker.child.killed) {
      worker.child.kill();
    }
  }
}

export async function runStreamingLocalPipeline() {
  await runNpmScript("auth:token:redis");

  const workers = WORKER_SCRIPTS.map(({ key, script }) => ({
    key,
    ...startNpmScript(script)
  }));
  const workerByKey = Object.fromEntries(workers.map((worker) => [worker.key, worker]));
  const allWorkersDone = Promise.all(workers.map((worker) => worker.done));
  const hsmtWorkersDone = Promise.all([
    workerByKey.detail.done,
    workerByKey.hsmt.done
  ]);
  try {
    await runNpmScript("stream:bulk");
    // Keep local pipeline behavior aligned with Docker streaming:
    // HSMT post jobs can run as soon as Detail -> HSMT is complete.
    await Promise.race([hsmtWorkersDone, allWorkersDone]);
    for (const script of POST_STREAMING_SCRIPTS) {
      await runNpmScript(script);
    }
    if (SCAN_CONFIG.hsmtYcktOcrEnabled) {
      const ocrWorker = startNpmScript("stream:worker:hsmt-ocr");
      try {
        await runNpmScript("stream:hsmt:ocr:publish");
        await ocrWorker.done;
      } catch (error) {
        stopWorkers([ocrWorker]);
        throw error;
      }
    }
    await allWorkersDone;
  } catch (error) {
    stopWorkers(workers);
    throw error;
  }
}

if (process.argv[1]?.endsWith("runStreamingLocalPipeline.js")) {
  runStreamingLocalPipeline().catch((error) => {
    console.error(`Streaming local pipeline failed: ${error.message}`);
    process.exitCode = 1;
  });
}
