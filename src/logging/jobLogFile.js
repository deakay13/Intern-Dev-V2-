import fs from "fs/promises";
import { join } from "path";
import { OUTPUT_PATHS } from "../config/appConfig.js";

function stamp(value = new Date()) {
  return value.toISOString().replace(/[:.]/g, "-");
}

export async function createJobLogFile(jobName) {
  await fs.mkdir(OUTPUT_PATHS.logDir, { recursive: true });
  const startedAt = new Date();
  const filePath = join(OUTPUT_PATHS.logDir, `${jobName}-${stamp(startedAt)}.log`);

  async function writeLine(level, message, data = undefined) {
    const payload = data === undefined ? "" : ` ${JSON.stringify(data)}`;
    await fs.appendFile(filePath, `[${new Date().toISOString()}] ${level} ${message}${payload}\n`, "utf-8");
  }

  return {
    filePath,
    startedAt,
    info: (message, data) => writeLine("INFO", message, data),
    warn: (message, data) => writeLine("WARN", message, data),
    error: (message, data) => writeLine("ERROR", message, data)
  };
}

export function durationSummary(startedAt, finishedAt = new Date()) {
  const durationMs = finishedAt.getTime() - startedAt.getTime();
  return {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs,
    durationSeconds: Number((durationMs / 1000).toFixed(3)),
    durationMinutes: Number((durationMs / 60000).toFixed(3))
  };
}
