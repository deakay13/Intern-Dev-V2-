import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cronMatchesDate,
  parseCronExpression,
  startCronScheduler
} from "../src/microservices/cronScheduler.js";
import { MICROSERVICES_CONFIG } from "../src/config/appConfig.js";
import {
  commandForScheduledPipelineStep,
  resolveScheduledPipelineSteps
} from "../src/microservices/runScheduledPipeline.js";

test("parses five-field cron expression with steps ranges and lists", () => {
  const schedule = parseCronExpression("*/15 1-3 * * 1,3,5");

  assert.deepEqual([...schedule.minutes].sort((left, right) => left - right), [0, 15, 30, 45]);
  assert.deepEqual([...schedule.hours].sort((left, right) => left - right), [1, 2, 3]);
  assert.equal(schedule.daysOfWeek.has(1), true);
  assert.equal(schedule.daysOfWeek.has(2), false);
});

test("matches cron in configured timezone", () => {
  const schedule = parseCronExpression("0 1 * * *");

  assert.equal(
    cronMatchesDate(schedule, new Date("2026-06-13T18:00:00.000Z"), "Asia/Ho_Chi_Minh"),
    true
  );
  assert.equal(
    cronMatchesDate(schedule, new Date("2026-06-13T17:59:00.000Z"), "Asia/Ho_Chi_Minh"),
    false
  );
});

test("matches cron day-of-month and day-of-week with standard OR semantics", () => {
  const sundaySchedule = parseCronExpression("0 1 15 * 7");

  assert.equal(
    cronMatchesDate(sundaySchedule, new Date("2026-06-13T18:00:00.000Z"), "Asia/Ho_Chi_Minh"),
    true,
    "day-of-week 7 should match Sunday"
  );
  assert.equal(
    cronMatchesDate(sundaySchedule, new Date("2026-07-14T18:00:00.000Z"), "Asia/Ho_Chi_Minh"),
    true,
    "day-of-month should match even when day-of-week does not"
  );
});

test("resolves scheduled full pipeline steps and commands", () => {
  const steps = resolveScheduledPipelineSteps("streaming,hsmt:extract,db:setup");

  assert.deepEqual(steps, ["streaming", "hsmt:extract", "db:setup"]);
  assert.equal(commandForScheduledPipelineStep("hsmt:extract"), "npm run scan:gzip:hsmt:extract");
  assert.equal(commandForScheduledPipelineStep("hsmt:ocr:publish"), "npm run stream:hsmt:ocr:publish");
  assert.equal(commandForScheduledPipelineStep("hsmt:ocr:worker"), "npm run stream:worker:hsmt-ocr");
});

test("defaults scheduled pipeline to crawl NDJSON import without mapped JSON artifacts", () => {
  const previous = process.env.SCHEDULED_PIPELINE_STEPS;
  delete process.env.SCHEDULED_PIPELINE_STEPS;

  try {
    assert.deepEqual(resolveScheduledPipelineSteps(), [
      "streaming",
      "db:setup",
      "db:import:procurement",
      "db:import:contract-po",
      "data:cleanup:gzip"
    ]);
    assert.equal(commandForScheduledPipelineStep("db:import:procurement"), "npm run db:import:procurement -- all");
    assert.equal(commandForScheduledPipelineStep("data:cleanup:gzip"), "npm run data:cleanup:gzip");
  } finally {
    if (previous === undefined) {
      delete process.env.SCHEDULED_PIPELINE_STEPS;
    } else {
      process.env.SCHEDULED_PIPELINE_STEPS = previous;
    }
  }
});

test("rejects malformed cron expressions and unsupported scheduled steps", () => {
  assert.throws(() => parseCronExpression("* * * *"), /must have 5 fields/);
  assert.throws(() => parseCronExpression("*/0 * * * *"), /Invalid cron step/);
  assert.throws(() => parseCronExpression("60 * * * *"), /Invalid cron range/);
  assert.throws(() => resolveScheduledPipelineSteps("streaming,unknown"), /Unsupported scheduled pipeline step/);
  assert.throws(() => commandForScheduledPipelineStep("unknown"), /Unsupported scheduled pipeline step/);
});

test("startCronScheduler returns disabled summary without creating a schedule", async (t) => {
  const previous = MICROSERVICES_CONFIG.scheduler.enabled;
  const previousProgress = process.env.TERMINAL_PROGRESS;
  MICROSERVICES_CONFIG.scheduler.enabled = false;
  process.env.TERMINAL_PROGRESS = "false";
  t.after(() => {
    MICROSERVICES_CONFIG.scheduler.enabled = previous;
    if (previousProgress === undefined) {
      delete process.env.TERMINAL_PROGRESS;
    } else {
      process.env.TERMINAL_PROGRESS = previousProgress;
    }
  });

  assert.deepEqual(await startCronScheduler(), { enabled: false });
});
