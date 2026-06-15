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
