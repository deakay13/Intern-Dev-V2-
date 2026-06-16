import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatabaseSql, createSchemaSql } from "../src/db/setupDatabase.js";

test("database setup SQL creates the configured database only when missing", () => {
  const sql = createDatabaseSql("WareHouseV2");

  assert.match(sql, /IF DB_ID\(N'WareHouseV2'\) IS NULL/);
  assert.match(sql, /CREATE DATABASE \[WareHouseV2\]/);
});

test("database setup SQL creates the configured schema only when missing", () => {
  const sql = createSchemaSql("dbo");

  assert.match(sql, /IF SCHEMA_ID\(N'dbo'\) IS NULL/);
  assert.match(sql, /CREATE SCHEMA \[dbo\]/);
});

test("database setup SQL escapes literals and validates identifiers", () => {
  const databaseSql = createDatabaseSql("Ware_House");
  assert.match(databaseSql, /IF DB_ID\(N'Ware_House'\) IS NULL/);
  assert.match(databaseSql, /CREATE DATABASE \[Ware_House\]/);

  const schemaSql = createSchemaSql("crawl_schema");
  assert.match(schemaSql, /IF SCHEMA_ID\(N'crawl_schema'\) IS NULL/);
  assert.match(schemaSql, /CREATE SCHEMA \[crawl_schema\]/);

  assert.throws(() => createDatabaseSql("Ware'House"), /must contain only/);
  assert.throws(() => createDatabaseSql("WareHouse];DROP"), /must contain only/);
  assert.throws(() => createSchemaSql("crawl schema"), /must contain only/);
});
