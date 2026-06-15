import { LOG_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "./flowLogContext.js";
import { createJobLogFile, errorSummary, writeJobResult } from "./jobLogFile.js";
import { runLogCleanup } from "./logRetention.js";
import { createTerminalProgress } from "./terminalProgress.js";

function hasFlag(name) {
  return process.argv.includes(name);
}

export async function runLogCleanupCommand() {
  const logger = await createJobLogFile("log-cleanup", FLOW_LOG_CONTEXTS.logCleanup);
  const progress = createTerminalProgress("[LogCleanup]");
  const dryRun = hasFlag("--dry-run") || LOG_CONFIG.cleanup.dryRun;
  try {
    progress.update(`retentionDays=${LOG_CONFIG.retentionDays} dryRun=${dryRun}`);
    await logger.info("log cleanup started", {
      retentionDays: LOG_CONFIG.retentionDays,
      dryRun,
      includeDb: LOG_CONFIG.cleanup.dbEnabled
    });
    const summary = await runLogCleanup({
      dryRun,
      includeDb: LOG_CONFIG.cleanup.dbEnabled
    });
    progress.finish(`deletedFiles=${summary.deletedFileCount} deletedDbRows=${summary.deletedDbRunRows + summary.deletedDbStepRows}`);
    await logger.info("log cleanup finished", summary);
    await writeJobResult(logger, summary.dbError ? "partial" : "success", summary);
    return summary;
  } catch (error) {
    progress.finish(`failed ${error.message}`);
    await logger.error("log cleanup failed", { error: errorSummary(error) });
    await writeJobResult(logger, "failed", { error: errorSummary(error) });
    throw error;
  }
}

if (process.argv[1]?.endsWith("cleanupLogs.js")) {
  runLogCleanupCommand().catch((error) => {
    console.error(`Log cleanup failed: ${error.message}`);
    process.exitCode = 1;
  });
}
