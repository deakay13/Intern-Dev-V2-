export const FLOW_LOG_CONTEXTS = Object.freeze({
  scheduler: {
    flowNumber: "0",
    flowName: "Cron scheduler",
    script: "scheduler:start",
    command: "npm run scheduler:start",
    phase: "schedule-pipeline"
  },
  logCleanup: {
    flowNumber: "0.1",
    flowName: "Log retention cleanup",
    script: "log:cleanup",
    command: "npm run log:cleanup",
    phase: "cleanup-runtime-and-db-logs"
  },
  gzipCleanup: {
    flowNumber: "8.1",
    flowName: "Gzip artifact cleanup",
    script: "data:cleanup:gzip",
    command: "npm run data:cleanup:gzip",
    phase: "cleanup-gzip-after-db-import"
  },
  authToken: {
    flowNumber: "1",
    flowName: "Portal auth",
    script: "auth:token",
    command: "npm run auth:token",
    phase: "capture-runtime-token"
  },
  smartSearchGzip: {
    flowNumber: "2",
    flowName: "Smart-search gzip",
    script: "scan:gzip:bulk",
    command: "npm run scan:gzip:bulk",
    phase: "download-gzip-and-filter"
  },
  detailGzip: {
    flowNumber: "3",
    flowName: "Detail gzip",
    script: "scan:gzip:details",
    command: "npm run scan:gzip:details",
    phase: "download-detail-and-contractor-result"
  },
  detailOnlyGzip: {
    flowNumber: "3.1",
    flowName: "Detail-only gzip",
    script: "scan:gzip:detail-only",
    command: "npm run scan:gzip:detail-only",
    phase: "download-detail-only"
  },
  contractorResultGzip: {
    flowNumber: "3.2",
    flowName: "Contractor-result gzip",
    script: "scan:gzip:contractor-result",
    command: "npm run scan:gzip:contractor-result",
    phase: "download-contractor-result"
  },
  contractPoGzip: {
    flowNumber: "4",
    flowName: "Contract PO gzip",
    script: "scan:gzip:hoso",
    command: "npm run scan:gzip:hoso",
    phase: "download-contract-list-and-detail"
  },
  contractPoExtract: {
    flowNumber: "4.1",
    flowName: "Contract PO offline extract",
    script: "scan:gzip:hoso:extract",
    command: "npm run scan:gzip:hoso:extract",
    phase: "offline-extract"
  },
  hsmtGzip: {
    flowNumber: "5",
    flowName: "HSMT gzip",
    script: "scan:gzip:hsmt",
    command: "npm run scan:gzip:hsmt",
    phase: "download-hsmt-gzip"
  },
  hsmtExtract: {
    flowNumber: "5.1",
    flowName: "HSMT offline extract",
    script: "scan:gzip:hsmt:extract",
    command: "npm run scan:gzip:hsmt:extract",
    phase: "offline-extract"
  },
  hsmtTechnicalFiles: {
    flowNumber: "5.2",
    flowName: "HSMT technical file download",
    script: "scan:gzip:hsmt:files",
    command: "npm run scan:gzip:hsmt:files",
    phase: "filter-and-download-binary-files"
  },
  hsmtYcktOcr: {
    flowNumber: "5.3",
    flowName: "HSMT YCKT OCR",
    script: "stream:worker:hsmt-ocr / stream:hsmt:ocr:publish",
    command: "npm run stream:worker:hsmt-ocr && npm run stream:hsmt:ocr:publish",
    phase: "ocr-selected-yckt-pdf"
  },
  dbMapping: {
    flowNumber: "6",
    flowName: "DB mapper",
    script: "db:import:procurement / db:import:contract-po",
    command: "npm run db:import:procurement -- all && npm run db:import:contract-po",
    phase: "map-crawl-ndjson-in-memory"
  },
  dbSetup: {
    flowNumber: "7",
    flowName: "SQL Server setup",
    script: "db:setup",
    command: "npm run db:setup",
    phase: "setup-database-schema"
  },
  procurementImport: {
    flowNumber: "8",
    flowName: "Procurement crawl import",
    script: "db:import:procurement",
    command: "npm run db:import:procurement",
    phase: "insert-database"
  },
  contractPoImport: {
    flowNumber: "8",
    flowName: "Contract PO import",
    script: "db:import:contract-po",
    command: "npm run db:import:contract-po",
    phase: "insert-database"
  },
  hsmtYcktFileImport: {
    flowNumber: "8.2",
    flowName: "HSMT YCKT file import",
    script: "db:import:hsmt-yckt-files",
    command: "npm run db:import:hsmt-yckt-files",
    phase: "update-hosomoithau-filetailieu"
  }
});
