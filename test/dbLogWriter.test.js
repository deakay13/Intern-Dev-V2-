import assert from "node:assert/strict";
import { test } from "node:test";
import { LOG_CONFIG } from "../src/config/appConfig.js";
import { writeJobResultToDb } from "../src/logging/dbLogWriter.js";

test("writeJobResultToDb skips database writes when DB logging is disabled", async (t) => {
  const previous = LOG_CONFIG.dbEnabled;
  LOG_CONFIG.dbEnabled = false;
  t.after(() => {
    LOG_CONFIG.dbEnabled = previous;
  });

  const result = await writeJobResultToDb({
    logger: { flowContext: { flowNumber: "2", flowName: "Bulk" } },
    status: "success",
    payload: { runId: "run-1" }
  });

  assert.deepEqual(result, { skipped: true, reason: "LOG_DB_ENABLED=false" });
});
