import { DB_CONFIG } from "../config/appConfig.js";
import { quoteSqlIdentifier, quoteSqlPath } from "./sqlIdentifiers.js";

export function detailTableNames(config = DB_CONFIG) {
  return {
    schema: quoteSqlIdentifier(config.schema, "DB_SCHEMA"),
    raw: quoteSqlPath(config.schema, config.tables.detailRaw),
    staging: quoteSqlPath(config.schema, config.tables.detailRawStaging),
    importRun: quoteSqlPath(config.schema, config.tables.importRun)
  };
}

export function createDatabaseSql(database) {
  const dbName = quoteSqlIdentifier(database, "DB_DATABASE");
  return `
IF DB_ID(N'${database}') IS NULL
BEGIN
  CREATE DATABASE ${dbName};
END
`;
}

export function createDetailSchemaSql(config = DB_CONFIG) {
  const names = detailTableNames(config);
  return `
IF SCHEMA_ID(N'${config.schema}') IS NULL
BEGIN
  EXEC(N'CREATE SCHEMA ${config.schema}');
END;

IF OBJECT_ID(N'${config.schema}.${config.tables.importRun}', N'U') IS NULL
BEGIN
  CREATE TABLE ${names.importRun} (
    runId UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_${config.tables.importRun} PRIMARY KEY,
    jobName NVARCHAR(100) NOT NULL,
    status NVARCHAR(30) NOT NULL,
    startedAt DATETIME2(3) NOT NULL,
    finishedAt DATETIME2(3) NULL,
    rowsRead INT NOT NULL CONSTRAINT DF_${config.tables.importRun}_RowsRead DEFAULT (0),
    rowsStaged INT NOT NULL CONSTRAINT DF_${config.tables.importRun}_RowsStaged DEFAULT (0),
    rowsInserted INT NOT NULL CONSTRAINT DF_${config.tables.importRun}_RowsInserted DEFAULT (0),
    rowsUpdated INT NOT NULL CONSTRAINT DF_${config.tables.importRun}_RowsUpdated DEFAULT (0),
    errorMessage NVARCHAR(MAX) NULL
  );
END;

IF OBJECT_ID(N'${config.schema}.${config.tables.detailRaw}', N'U') IS NULL
BEGIN
  CREATE TABLE ${names.raw} (
    recordKey NVARCHAR(200) NOT NULL CONSTRAINT PK_${config.tables.detailRaw} PRIMARY KEY,
    sourceGroup NVARCHAR(50) NOT NULL,
    bidForm NVARCHAR(50) NULL,
    id NVARCHAR(100) NULL,
    notifyId NVARCHAR(100) NULL,
    notifyNo NVARCHAR(100) NULL,
    payloadHash CHAR(64) NOT NULL,
    payloadJson NVARCHAR(MAX) NOT NULL,
    firstImportedAt DATETIME2(3) NOT NULL CONSTRAINT DF_${config.tables.detailRaw}_FirstImportedAt DEFAULT SYSUTCDATETIME(),
    lastImportedAt DATETIME2(3) NOT NULL CONSTRAINT DF_${config.tables.detailRaw}_LastImportedAt DEFAULT SYSUTCDATETIME()
  );
END;

IF OBJECT_ID(N'${config.schema}.${config.tables.detailRawStaging}', N'U') IS NULL
BEGIN
  CREATE TABLE ${names.staging} (
    runId UNIQUEIDENTIFIER NOT NULL,
    recordKey NVARCHAR(200) NOT NULL,
    sourceGroup NVARCHAR(50) NOT NULL,
    bidForm NVARCHAR(50) NULL,
    id NVARCHAR(100) NULL,
    notifyId NVARCHAR(100) NULL,
    notifyNo NVARCHAR(100) NULL,
    payloadHash CHAR(64) NOT NULL,
    payloadJson NVARCHAR(MAX) NOT NULL
  );
END;

IF NOT EXISTS (
  SELECT 1
  FROM sys.indexes
  WHERE name = N'IX_${config.tables.detailRawStaging}_RunId'
    AND object_id = OBJECT_ID(N'${config.schema}.${config.tables.detailRawStaging}')
)
BEGIN
  CREATE INDEX IX_${config.tables.detailRawStaging}_RunId
    ON ${names.staging} (runId, recordKey);
END;
`;
}

export function mergeDetailRawSql(config = DB_CONFIG) {
  const names = detailTableNames(config);
  return `
DECLARE @changes TABLE (actionName NVARCHAR(10) NOT NULL);

MERGE ${names.raw} AS target
USING (
  SELECT runId, recordKey, sourceGroup, bidForm, id, notifyId, notifyNo, payloadHash, payloadJson
  FROM (
    SELECT
      runId,
      recordKey,
      sourceGroup,
      bidForm,
      id,
      notifyId,
      notifyNo,
      payloadHash,
      payloadJson,
      ROW_NUMBER() OVER (PARTITION BY recordKey ORDER BY recordKey) AS rowNumber
    FROM ${names.staging}
    WHERE runId = @runId
  ) AS ranked
  WHERE rowNumber = 1
) AS source
ON target.recordKey = source.recordKey
WHEN MATCHED AND target.payloadHash <> source.payloadHash THEN
  UPDATE SET
    sourceGroup = source.sourceGroup,
    bidForm = source.bidForm,
    id = source.id,
    notifyId = source.notifyId,
    notifyNo = source.notifyNo,
    payloadHash = source.payloadHash,
    payloadJson = source.payloadJson,
    lastImportedAt = SYSUTCDATETIME()
WHEN NOT MATCHED BY TARGET THEN
  INSERT (recordKey, sourceGroup, bidForm, id, notifyId, notifyNo, payloadHash, payloadJson)
  VALUES (source.recordKey, source.sourceGroup, source.bidForm, source.id, source.notifyId, source.notifyNo, source.payloadHash, source.payloadJson)
OUTPUT $action INTO @changes(actionName);

DELETE FROM ${names.staging}
WHERE runId = @runId;

SELECT
  COALESCE(SUM(CASE WHEN actionName = N'INSERT' THEN 1 ELSE 0 END), 0) AS rowsInserted,
  COALESCE(SUM(CASE WHEN actionName = N'UPDATE' THEN 1 ELSE 0 END), 0) AS rowsUpdated
FROM @changes;
`;
}
