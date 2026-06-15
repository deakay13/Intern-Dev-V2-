import { spawn } from "node:child_process";

const WORKER_SCRIPTS = [
  "stream:worker:detail",
  "stream:worker:contractor-result",
  "stream:worker:hoso",
  "stream:worker:hsmt"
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

  const workers = WORKER_SCRIPTS.map(startNpmScript);
  try {
    await runNpmScript("stream:bulk");
    await Promise.all(workers.map((worker) => worker.done));
    for (const script of POST_STREAMING_SCRIPTS) {
      await runNpmScript(script);
    }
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
