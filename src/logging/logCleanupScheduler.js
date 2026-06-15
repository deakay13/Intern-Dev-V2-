import fs from "fs/promises";
import { dirname } from "path";
import { LOG_CONFIG } from "../config/appConfig.js";
import { cronMatchesDate, parseCronExpression } from "../microservices/cronScheduler.js";
import { createTerminalProgress } from "./terminalProgress.js";
import { runLogCleanupCommand } from "./cleanupLogs.js";

async function acquireLock(lockFile, runId, staleMs) {
  await fs.mkdir(dirname(lockFile), { recursive: true });
  try {
    const handle = await fs.open(lockFile, "wx");
    await handle.writeFile(JSON.stringify({ runId, pid: process.pid, lockedAt: new Date().toISOString() }, null, 2));
    await handle.close();
    return true;
  } catch (error) {
    if (error.code !== "EEXIST") {
      throw error;
    }
    const stat = await fs.stat(lockFile).catch(() => null);
    if (stat && Date.now() - stat.mtimeMs > staleMs) {
      await fs.rm(lockFile, { force: true });
      return acquireLock(lockFile, runId, staleMs);
    }
    return false;
  }
}

async function releaseLock(lockFile) {
  await fs.rm(lockFile, { force: true });
}

function zonedMinuteKey(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    minute: "2-digit",
    hour: "2-digit",
    day: "2-digit",
    month: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const value = (type) => parts.find((part) => part.type === type)?.value;
  return `${value("month")}-${value("day")}-${value("hour")}-${value("minute")}`;
}

export async function runScheduledLogCleanup({ reason = "cron" } = {}) {
  const runId = `log-cleanup-cron-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const lock = LOG_CONFIG.cleanup.lockFile;
  if (!(await acquireLock(lock, runId, LOG_CONFIG.cleanup.lockStaleMs))) {
    return { skipped: true, reason, skipReason: "log-cleanup-lock-active", lockFile: lock };
  }

  try {
    return await runLogCleanupCommand();
  } finally {
    await releaseLock(lock);
  }
}

export async function startLogCleanupScheduler({ once = false } = {}) {
  const progress = createTerminalProgress("[LogCleanupCron]");

  if (once) {
    return runScheduledLogCleanup({ reason: "manual-once" });
  }

  if (!LOG_CONFIG.cleanup.enabled) {
    progress.finish("disabled LOG_CLEANUP_SCHEDULER_ENABLED=false");
    return { enabled: false };
  }

  const schedule = parseCronExpression(LOG_CONFIG.cleanup.cron);
  let lastMatchedMinute = null;
  progress.update(`waiting cron="${LOG_CONFIG.cleanup.cron}" timezone=${LOG_CONFIG.cleanup.timezone}`);

  if (LOG_CONFIG.cleanup.runOnStart) {
    runScheduledLogCleanup({ reason: "run-on-start" }).catch((error) => {
      console.error(`Log cleanup run-on-start failed: ${error.message}`);
    });
  }

  setInterval(() => {
    const now = new Date();
    const key = zonedMinuteKey(now, LOG_CONFIG.cleanup.timezone);
    if (key === lastMatchedMinute || !cronMatchesDate(schedule, now, LOG_CONFIG.cleanup.timezone)) {
      return;
    }
    lastMatchedMinute = key;
    runScheduledLogCleanup({ reason: "cron" }).catch((error) => {
      console.error(`Log cleanup cron failed: ${error.message}`);
    });
  }, LOG_CONFIG.cleanup.pollMs);

  return { enabled: true, cron: LOG_CONFIG.cleanup.cron, timezone: LOG_CONFIG.cleanup.timezone };
}

if (process.argv[1]?.endsWith("logCleanupScheduler.js")) {
  startLogCleanupScheduler({ once: process.argv.includes("--once") }).catch((error) => {
    console.error(`Log cleanup scheduler failed: ${error.message}`);
    process.exitCode = 1;
  });
}
