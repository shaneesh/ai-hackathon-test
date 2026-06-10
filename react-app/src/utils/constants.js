export const DIALECT_LABELS = {
  mysql:      "MySQL / MariaDB",
  postgresql: "PostgreSQL",
  mssql:      "SQL Server (T-SQL)",
  oracle:     "Oracle (PL/SQL)",
  sqlite:     "SQLite",
  bigquery:   "BigQuery (Standard SQL)",
};

export const DIALECTS = Object.entries(DIALECT_LABELS).map(([value, label]) => ({
  value,
  label,
}));
