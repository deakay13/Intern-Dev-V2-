import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cronMatchesDate,
  parseCronExpression
} from "../src/microservices/cronScheduler.js";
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
});

test("defaults scheduled pipeline to crawl NDJSON import without mapped JSON artifacts", () => {
  const previous = process.env.SCHEDULED_PIPELINE_STEPS;
  delete process.env.SCHEDULED_PIPELINE_STEPS;

  try {
    assert.deepEqual(resolveScheduledPipelineSteps(), [
      "streaming",
      "hsmt:extract",
      "hsmt:files",
      "db:setup",
      "db:import:procurement",
      "db:import:contract-po"
    ]);
    assert.equal(commandForScheduledPipelineStep("db:import:procurement"), "npm run db:import:procurement -- all");
  } finally {
    if (previous === undefined) {
      delete process.env.SCHEDULED_PIPELINE_STEPS;
    } else {
      process.env.SCHEDULED_PIPELINE_STEPS = previous;
    }
  }
});
