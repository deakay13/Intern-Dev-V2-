import { spawn } from "node:child_process";

const DEFAULT_STEPS = [
  "streaming",
  "detail:extract",
  "db:setup",
  "db:import:procurement",
  "db:import:contract-po",
  "data:cleanup:gzip"
];

const STEP_COMMANDS = {
  // The default streaming command already includes HSMT extract/files.
  // The explicit hsmt:* steps remain available for recovery/custom schedules.
  streaming: () => process.env.SCHEDULED_PIPELINE_STREAMING_COMMAND || "npm run services:streaming",
  "hsmt:extract": () => "npm run scan:gzip:hsmt:extract",
  "hsmt:files": () => "npm run scan:gzip:hsmt:files",
  "hsmt:ocr:publish": () => "npm run stream:hsmt:ocr:publish",
  "hsmt:ocr:worker": () => "npm run stream:worker:hsmt-ocr",
  "detail:extract": () => "node src/scan/extractDetailGzip.js",
  "db:setup": () => "npm run db:setup",
  "db:import:procurement": () => "npm run db:import:procurement -- all",
  "db:import:contract-po": () => "npm run db:import:contract-po",
  "data:cleanup:gzip": () => "npm run data:cleanup:gzip"
};

function csv(value, fallback) {
  const items = String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : fallback;
}

function runCommand(command) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, {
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
      reject(new Error(`${command} exited with code ${code}`));
    });
  });
}

export function resolveScheduledPipelineSteps(value = process.env.SCHEDULED_PIPELINE_STEPS) {
  const steps = csv(value, DEFAULT_STEPS);
  for (const step of steps) {
    if (!STEP_COMMANDS[step]) {
      throw new Error(`Unsupported scheduled pipeline step: ${step}`);
    }
  }
  return steps;
}

export function commandForScheduledPipelineStep(step) {
  const factory = STEP_COMMANDS[step];
  if (!factory) {
    throw new Error(`Unsupported scheduled pipeline step: ${step}`);
  }
  return factory();
}

export async function runScheduledPipeline() {
  const steps = resolveScheduledPipelineSteps();
  for (const step of steps) {
    const command = commandForScheduledPipelineStep(step);
    console.log(`[scheduled-pipeline] step=${step} command="${command}"`);
    await runCommand(command);
  }
}

if (process.argv[1]?.endsWith("runScheduledPipeline.js")) {
  runScheduledPipeline().catch((error) => {
    console.error(`Scheduled pipeline failed: ${error.message}`);
    process.exitCode = 1;
  });
}
