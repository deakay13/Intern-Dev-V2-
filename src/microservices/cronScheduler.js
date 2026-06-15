import fs from "fs/promises";
import { dirname, join } from "path";
import { spawn } from "node:child_process";
import { MICROSERVICES_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import { createTerminalProgress } from "../logging/terminalProgress.js";

const DEFAULT_POLL_MS = 30_000;
const DEFAULT_LOCK_STALE_MS = 24 * 60 * 60 * 1000;

function toPositiveInt(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function parseCronField(field, min, max) {
  const values = new Set();
  for (const part of String(field).split(",")) {
    const [rangePart, stepPart] = part.split("/");
    const step = stepPart ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) {
      throw new Error(`Invalid cron step: ${part}`);
    }

    let start;
    let end;
    if (rangePart === "*") {
      start = min;
      end = max;
    } else if (rangePart.includes("-")) {
      const [left, right] = rangePart.split("-").map(Number);
      start = left;
      end = right;
    } else {
      start = Number(rangePart);
      end = start;
    }

    if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) {
      throw new Error(`Invalid cron range: ${part}`);
    }

    for (let value = start; value <= end; value += step) {
      values.add(value);
    }
  }
  return values;
}

function parseCronDayOfWeekField(field) {
  const values = parseCronField(field, 0, 7);
  if (values.has(7)) {
    values.delete(7);
    values.add(0);
  }
  return values;
}

export function parseCronExpression(expression) {
  const fields = String(expression ?? "").trim().split(/\s+/);
  if (fields.length !== 5) {
    throw new Error(`Cron expression must have 5 fields: ${expression}`);
  }

  return {
    minutes: parseCronField(fields[0], 0, 59),
    hours: parseCronField(fields[1], 0, 23),
    daysOfMonth: parseCronField(fields[2], 1, 31),
    months: parseCronField(fields[3], 1, 12),
    daysOfWeek: parseCronDayOfWeekField(fields[4]),
    daysOfMonthAny: fields[2] === "*",
    daysOfWeekAny: fields[4] === "*"
  };
}

function zonedDateParts(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    minute: "2-digit",
    hour: "2-digit",
    day: "2-digit",
    month: "2-digit",
    weekday: "short",
    hourCycle: "h23"
  }).formatToParts(date);
  const partValue = (type) => parts.find((part) => part.type === type)?.value;
  const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    minute: Number(partValue("minute")),
    hour: Number(partValue("hour")),
    dayOfMonth: Number(partValue("day")),
    month: Number(partValue("month")),
    dayOfWeek: weekdays[partValue("weekday")]
  };
}

export function cronMatchesDate(schedule, date, timezone) {
  const parts = zonedDateParts(date, timezone);
  const dayOfMonthMatches = schedule.daysOfMonth.has(parts.dayOfMonth);
  const dayOfWeekMatches = schedule.daysOfWeek.has(parts.dayOfWeek);
  const dayMatches = schedule.daysOfMonthAny && schedule.daysOfWeekAny
    ? true
    : schedule.daysOfMonthAny
      ? dayOfWeekMatches
      : schedule.daysOfWeekAny
        ? dayOfMonthMatches
        : dayOfMonthMatches || dayOfWeekMatches;

  return schedule.minutes.has(parts.minute)
    && schedule.hours.has(parts.hour)
    && schedule.months.has(parts.month)
    && dayMatches;
}

function minuteKey(date, timezone) {
  const parts = zonedDateParts(date, timezone);
  return `${parts.month}-${parts.dayOfMonth}-${parts.hour}-${parts.minute}`;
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

function schedulerOptions() {
  return {
    enabled: MICROSERVICES_CONFIG.scheduler.enabled,
    cron: MICROSERVICES_CONFIG.scheduler.cron,
    timezone: MICROSERVICES_CONFIG.scheduler.timezone,
    command: MICROSERVICES_CONFIG.scheduler.command,
    runOnStart: MICROSERVICES_CONFIG.scheduler.runOnStart,
    pollMs: MICROSERVICES_CONFIG.scheduler.pollMs,
    lockFile: MICROSERVICES_CONFIG.scheduler.lockFile,
    lockStaleMs: MICROSERVICES_CONFIG.scheduler.lockStaleMs
  };
}

export async function runScheduledCommand({ reason = "cron", once = false } = {}) {
  const options = schedulerOptions();
  const logger = await createJobLogFile("cron-scheduler-run", FLOW_LOG_CONTEXTS.scheduler);
  const startedAt = logger.startedAt;
  const runId = `cron-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const progress = createTerminalProgress("[CronJob]");

  if (!(await acquireLock(options.lockFile, runId, options.lockStaleMs))) {
    const summary = {
      runId,
      reason,
      skipped: true,
      skipReason: "scheduler-lock-active",
      lockFile: options.lockFile,
      once
    };
    progress.finish(`skipped lock-active runId=${runId}`);
    await logger.warn("cron scheduler run skipped", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  }

  try {
    progress.update(`running reason=${reason}`);
    await logger.info("cron scheduler command started", {
      runId,
      reason,
      command: options.command,
      cron: options.cron,
      timezone: options.timezone,
      lockFile: options.lockFile
    });
    await runCommand(options.command);
    const speed = durationSummary(startedAt);
    const summary = {
      runId,
      reason,
      command: options.command,
      cron: options.cron,
      timezone: options.timezone,
      ...speed
    };
    progress.finish(`done runId=${runId} duration=${speed.durationSeconds}s`);
    await logger.info("cron scheduler command finished", summary);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    const speed = durationSummary(startedAt);
    progress.finish(`failed ${error.message}`);
    await logger.error("cron scheduler command failed", {
      runId,
      reason,
      command: options.command,
      ...speed,
      error: errorSummary(error)
    });
    await writeJobResult(logger, "failed", {
      runId,
      reason,
      command: options.command,
      ...speed,
      error: errorSummary(error)
    });
    throw error;
  } finally {
    await releaseLock(options.lockFile);
  }
}

export async function startCronScheduler({ once = false } = {}) {
  const options = schedulerOptions();
  const progress = createTerminalProgress("[CronJob]");

  if (once) {
    return runScheduledCommand({ reason: "manual-once", once: true });
  }

  if (!options.enabled) {
    progress.finish("disabled SCHEDULER_ENABLED=false");
    return { enabled: false };
  }

  const schedule = parseCronExpression(options.cron);
  let lastMatchedMinute = null;
  progress.update(`waiting cron="${options.cron}" timezone=${options.timezone}`);

  if (options.runOnStart) {
    runScheduledCommand({ reason: "run-on-start" }).catch((error) => {
      console.error(`Cron run-on-start failed: ${error.message}`);
    });
  }

  setInterval(() => {
    const now = new Date();
    const key = minuteKey(now, options.timezone);
    if (key === lastMatchedMinute || !cronMatchesDate(schedule, now, options.timezone)) {
      return;
    }
    lastMatchedMinute = key;
    runScheduledCommand({ reason: "cron" }).catch((error) => {
      console.error(`Cron scheduled run failed: ${error.message}`);
    });
  }, options.pollMs);

  return { enabled: true, cron: options.cron, timezone: options.timezone };
}

if (process.argv[1]?.endsWith("cronScheduler.js")) {
  startCronScheduler({ once: process.argv.includes("--once") }).catch((error) => {
    console.error(`Cron scheduler failed: ${error.message}`);
    process.exitCode = 1;
  });
}
