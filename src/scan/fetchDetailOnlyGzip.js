import { fetchDetailGzipByBidForm } from "./fetchDetailGzip.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";

export async function fetchDetailOnlyGzip() {
  return fetchDetailGzipByBidForm({
    includeContractorResult: false,
    logContext: FLOW_LOG_CONTEXTS.detailOnlyGzip,
    logFilePrefix: "detail-only-gzip"
  });
}

if (process.argv[1]?.endsWith("fetchDetailOnlyGzip.js")) {
  fetchDetailOnlyGzip()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((error) => {
      process.exitCode = 1;
      console.error(`Fetch detail-only gzip failed: ${error.message}`);
    });
}
