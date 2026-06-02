import { fileURLToPath } from "url";
import { DB_CONFIG } from "../config/appConfig.js";
import { createJobLogFile, durationSummary } from "../logging/jobLogFile.js";
import { createDatabaseSql, createDetailSchemaSql } from "./detailSchema.js";
import { createProcurementSchemaSql } from "./procurementSchema.js";
import { createSqlPool } from "./sqlServerPool.js";

export async function setupDatabase() {
  const logger = await createJobLogFile("db-setup");
  const startedAt = logger.startedAt;
  let masterPool;
  let dbPool;

  await logger.info("database setup started", {
    server: DB_CONFIG.server,
    instanceName: DB_CONFIG.instanceName || null,
    rawServer: DB_CONFIG.rawServer,
    port: DB_CONFIG.port,
    database: DB_CONFIG.database,
    schema: DB_CONFIG.schema
  });

  try {
    masterPool = await createSqlPool("master");
    await masterPool.request().batch(createDatabaseSql(DB_CONFIG.database));

    dbPool = await createSqlPool(DB_CONFIG.database);
    await dbPool.request().batch(createDetailSchemaSql(DB_CONFIG));
    await dbPool.request().batch(createProcurementSchemaSql(DB_CONFIG));

    const speed = durationSummary(startedAt);
    await logger.info("database setup finished", speed);
    return {
      logFile: logger.filePath,
      database: DB_CONFIG.database,
      schema: DB_CONFIG.schema,
      speed
    };
  } catch (error) {
    await logger.error("database setup failed", { error: error.message });
    throw error;
  } finally {
    if (dbPool) {
      await dbPool.close();
    }
    if (masterPool) {
      await masterPool.close();
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const summary = await setupDatabase();
    console.log(JSON.stringify(summary, null, 2));
  } catch (error) {
    process.exitCode = 1;
    console.error(`Database setup failed: ${error.message}`);
  }
}
