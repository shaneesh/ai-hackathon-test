import * as XLSX from "xlsx";

/**
 * parseExcelWorkbook
 *
 * Accepts an XLSX workbook object (from XLSX.read()).
 * Returns: { [sheetName]: [{tableName, columns: [{name, type, pk, fk, nullable, desc}]}] }
 *
 * Handles:
 *  - Sheets with a "table" column → groups rows by table name
 *  - Sheets without a "table" column → treats the whole sheet as one table (sheet name = table name)
 *  - Fuzzy header detection: scans first 10 rows for header keywords
 *  - Mixed capitalisation and spacing in header names
 */
export function parseExcelWorkbook(wb) {
  const result = {};

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
    if (!rows || rows.length < 2) continue;

    const headerIdx = detectHeaderRow(rows);
    if (headerIdx === -1) continue;

    const headers = rows[headerIdx].map((h) => String(h).toLowerCase().trim());

    const colIdx = {
      table:    findCol(headers, ["table", "table name", "tablename", "tbl", "table_name", "entity"]),
      column:   findCol(headers, ["column", "col", "field", "column name", "col_name", "column_name", "attribute", "property"]),
      type:     findCol(headers, ["type", "data type", "datatype", "dtype", "data_type", "col_type", "column type"]),
      pk:       findCol(headers, ["pk", "primary key", "primary", "is pk", "is_pk", "key", "primarykey"]),
      fk:       findCol(headers, ["fk", "foreign key", "references", "ref", "foreign", "is_fk", "is fk", "foreignkey"]),
      nullable: findCol(headers, ["null", "nullable", "allow null", "allow_null", "is_nullable", "not null", "required"]),
      desc:     findCol(headers, ["description", "desc", "comment", "remarks", "note", "notes"]),
    };

    const tables = {};

    for (let i = headerIdx + 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.every((c) => c === "")) continue;

      // Determine table name: from dedicated column, or fall back to sheet name
      const tableName =
        colIdx.table >= 0
          ? String(row[colIdx.table] || "").trim()
          : sheetName;

      if (!tableName) continue;

      // Column name: from dedicated column, or first non-empty cell
      const colName =
        colIdx.column >= 0
          ? String(row[colIdx.column] || "").trim()
          : String(row.find((c) => c !== "") || "").trim();

      if (!colName) continue;

      const colType    = colIdx.type    >= 0 ? String(row[colIdx.type]    || "VARCHAR").trim() : "VARCHAR";
      const isPK       = colIdx.pk      >= 0 ? isTruthy(row[colIdx.pk])   : false;
      const isFK       = colIdx.fk      >= 0 ? isTruthy(row[colIdx.fk])   : false;
      // "required" column means NOT nullable — invert logic
      const isNullable = colIdx.nullable >= 0
        ? headers[colIdx.nullable].includes("required")
          ? !isTruthy(row[colIdx.nullable])
          : isTruthy(row[colIdx.nullable])
        : true;
      const description = colIdx.desc >= 0 ? String(row[colIdx.desc] || "").trim() : "";

      if (!tables[tableName]) tables[tableName] = [];
      tables[tableName].push({ name: colName, type: colType, pk: isPK, fk: isFK, nullable: isNullable, desc: description });
    }

    if (Object.keys(tables).length > 0) {
      result[sheetName] = Object.entries(tables).map(([tName, cols]) => ({
        tableName: tName,
        columns: cols,
      }));
    }
  }

  return result;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function detectHeaderRow(rows) {
  const keywords = ["column", "table", "type", "field", "pk", "fk", "name", "data type", "tablename", "attribute"];
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const row = rows[i].map((c) => String(c).toLowerCase());
    if (keywords.some((k) => row.some((c) => c.includes(k)))) return i;
  }
  return rows.length > 0 ? 0 : -1;
}

function findCol(headers, candidates) {
  for (const c of candidates) {
    const idx = headers.findIndex((h) => h === c || h.includes(c));
    if (idx >= 0) return idx;
  }
  return -1;
}

function isTruthy(v) {
  const s = String(v).toLowerCase().trim();
  return ["y", "yes", "true", "1", "pk", "fk", "x", "✓", "✔"].includes(s) || v === true;
}
