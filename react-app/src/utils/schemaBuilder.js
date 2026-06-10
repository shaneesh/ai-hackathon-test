/**
 * schemaBuilder.js
 *
 * Converts parsed schemaData into two representations:
 *
 *  buildSchemaText(schemaData)
 *    → Full DDL-style text used as fallback in the LLM system prompt
 *      when no vector store is available.
 *
 *  buildChunks(schemaData)
 *    → Array of { text, tableName, sheetName } — one chunk per table.
 *      Each chunk is a self-contained, rich description of the table:
 *      table name, column names, types, constraints, descriptions.
 *      This is what gets embedded by gte-large.
 *
 * Chunk design notes:
 *   - Written in natural language + DDL hybrid so gte-large can match
 *     against natural language queries ("accounts with balances") as well
 *     as technical ones ("ACCOUNT_BALANCE DECIMAL").
 *   - Each chunk is under ~500 tokens to stay well within gte-large's
 *     512-token context window.
 */

export function buildSchemaText(schemaData) {
  const parts = [];
  for (const [sheet, tables] of Object.entries(schemaData)) {
    parts.push(`-- Sheet: ${sheet}`);
    for (const { tableName, columns } of tables) {
      parts.push(buildTableDDL(tableName, columns));
    }
    parts.push("");
  }
  return parts.join("\n");
}

export function buildChunks(schemaData) {
  const chunks = [];
  for (const [sheetName, tables] of Object.entries(schemaData)) {
    for (const { tableName, columns } of tables) {
      const ddl   = buildTableDDL(tableName, columns);
      const prose = buildTableProse(tableName, columns);
      chunks.push({
        text: `${ddl}\n\n${prose}`,
        tableName,
        sheetName,
      });
    }
  }
  return chunks;
}

// ── Internal builders ────────────────────────────────────────────────────────

function buildTableDDL(tableName, columns) {
  const colDefs = columns.map((c) => {
    let def = `  ${c.name} ${c.type}`;
    if (c.pk)        def += " PRIMARY KEY";
    if (c.fk)        def += " REFERENCES [FK]";
    if (!c.nullable) def += " NOT NULL";
    if (c.desc)      def += `  -- ${c.desc}`;
    return def;
  });
  return `CREATE TABLE ${tableName} (\n${colDefs.join(",\n")}\n);`;
}

function buildTableProse(tableName, columns) {
  const pks  = columns.filter((c) => c.pk).map((c) => c.name);
  const fks  = columns.filter((c) => c.fk).map((c) => c.name);
  const reqs = columns.filter((c) => !c.nullable).map((c) => c.name);

  const lines = [
    `Table "${tableName}" has ${columns.length} column(s): ${columns.map((c) => c.name).join(", ")}.`,
  ];
  if (pks.length)  lines.push(`Primary key(s): ${pks.join(", ")}.`);
  if (fks.length)  lines.push(`Foreign key(s): ${fks.join(", ")}.`);
  if (reqs.length) lines.push(`Required (NOT NULL): ${reqs.join(", ")}.`);

  // Include descriptions for columns that have them
  const withDesc = columns.filter((c) => c.desc);
  if (withDesc.length) {
    withDesc.forEach((c) => lines.push(`${c.name}: ${c.desc}`));
  }

  return lines.join(" ");
}
