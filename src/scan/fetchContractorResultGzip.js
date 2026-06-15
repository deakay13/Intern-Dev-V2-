import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import {
  createJobLogFile,
  durationSummary,
  errorSummary,
  writeJobResult
} from "../logging/jobLogFile.js";
import { readOrCreateRuntimeToken } from "./gzipSupport.js";
import { readEnabledDetailApiGroups } from "./fetchDetailGzip.js";
import { fetchContractorResultGzipByGroups } from "./detailContractorResultFetcher.js";

export async function fetchContractorResultGzip() {
  const logger = await createJobLogFile("contractor-result-gzip", FLOW_LOG_CONTEXTS.contractorResultGzip);
  const startedAt = logger.startedAt;

  try {
    const runtime = await readOrCreateRuntimeToken();
    const groups = await readEnabledDetailApiGroups();
    const summary = await fetchContractorResultGzipByGroups(runtime, groups, logger);
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    const failure = {
      ...durationSummary(startedAt),
      error: errorSummary(error)
    };
    await logger.error("contractor-result command failed", failure);
    await writeJobResult(logger, "failed", failure);
    throw error;
  }
}

if (process.argv[1]?.endsWith("fetchContractorResultGzip.js")) {
  fetchContractorResultGzip()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      process.exitCode = 1;
      console.error(`Fetch contractor-result gzip failed: ${error.message}`);
    });
}
