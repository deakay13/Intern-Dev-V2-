const IDENTIFIER_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function assertSqlIdentifier(value, label) {
  if (!IDENTIFIER_PATTERN.test(String(value ?? ""))) {
    throw new Error(`${label} must contain only letters, numbers and underscores, and cannot start with a number.`);
  }
}

export function quoteSqlIdentifier(value, label = "SQL identifier") {
  assertSqlIdentifier(value, label);
  return `[${value}]`;
}

export function quoteSqlPath(schema, table) {
  return `${quoteSqlIdentifier(schema, "DB_SCHEMA")}.${quoteSqlIdentifier(table, "table name")}`;
}
