import sql from "mssql";
import { DB_CONFIG } from "../config/appConfig.js";

export function assertSqlAuthConfig(config = DB_CONFIG) {
  if (!config.user || !config.password) {
    throw new Error("SQL Server import requires DB_USER and DB_PASSWORD in .env.");
  }
}

export function buildPoolConfig(database = DB_CONFIG.database) {
  assertSqlAuthConfig();

  const config = {
    server: DB_CONFIG.server,
    database,
    user: DB_CONFIG.user,
    password: DB_CONFIG.password,
    connectionTimeout: DB_CONFIG.connectionTimeoutMs,
    requestTimeout: DB_CONFIG.requestTimeoutMs,
    options: {
      encrypt: DB_CONFIG.encrypt,
      trustServerCertificate: DB_CONFIG.trustServerCertificate
    },
    pool: {
      max: 5,
      min: 0,
      idleTimeoutMillis: 30000
    }
  };

  if (DB_CONFIG.instanceName) {
    config.options.instanceName = DB_CONFIG.instanceName;
  } else {
    config.port = DB_CONFIG.port;
  }

  return config;
}

export async function createSqlPool(database = DB_CONFIG.database) {
  const pool = new sql.ConnectionPool(buildPoolConfig(database));
  await pool.connect();
  return pool;
}

export { sql };
