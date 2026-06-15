import { fileURLToPath } from "url";
import { DB_CONFIG } from "../config/appConfig.js";
import { FLOW_LOG_CONTEXTS } from "../logging/flowLogContext.js";
import { createJobLogFile, durationSummary, errorSummary, writeJobResult } from "../logging/jobLogFile.js";
import { createProcurementSchemaSql } from "./procurementSchema.js";
import { quoteSqlIdentifier } from "./sqlIdentifiers.js";
import { createSqlPool } from "./sqlServerPool.js";

function sqlString(value) {
  return String(value).replace(/'/g, "''");
}

export function createDatabaseSql(database) {
  const databaseName = quoteSqlIdentifier(database, "DB_DATABASE");
  const databaseLiteral = sqlString(database);
  return `
IF DB_ID(N'${databaseLiteral}') IS NULL
BEGIN
  CREATE DATABASE ${databaseName};
END;
`;
}

export function createSchemaSql(schema) {
  const schemaName = quoteSqlIdentifier(schema, "DB_SCHEMA");
  const schemaLiteral = sqlString(schema);
  return `
IF SCHEMA_ID(N'${schemaLiteral}') IS NULL
BEGIN
  EXEC(N'CREATE SCHEMA ${schemaName}');
END;
`;
}

export async function setupDatabase() {
  const logger = await createJobLogFile("db-setup", FLOW_LOG_CONTEXTS.dbSetup);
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
    await dbPool.request().batch(createSchemaSql(DB_CONFIG.schema));
    await dbPool.request().batch(createProcurementSchemaSql(DB_CONFIG));

    const speed = durationSummary(startedAt);
    await logger.info("database setup finished", speed);
    const summary = {
      logFile: logger.filePath,
      database: DB_CONFIG.database,
      schema: DB_CONFIG.schema,
      speed
    };
    await writeJobResult(logger, "success", summary);
    return summary;
  } catch (error) {
    const speed = durationSummary(startedAt);
    await logger.error("database setup failed", { ...speed, error: errorSummary(error) });
    await writeJobResult(logger, "failed", { ...speed, error: errorSummary(error) });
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
