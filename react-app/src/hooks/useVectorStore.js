import { useState, useCallback, useRef } from "react";
import { parseExcelWorkbook } from "../utils/excelParser";
import { buildSchemaText, buildChunks } from "../utils/schemaBuilder";

/**
 * useVectorStore
 *
 * Manages the full ingestion pipeline:
 *  1. Parse Excel workbook → structured schemaData
 *  2. Build one text chunk per table
 *  3. Embed each chunk via gte-large (Ollama /api/embeddings)
 *  4. Store {chunk, vector} pairs in memory
 *
 * Exposes similaritySearch(queryText, topK) for the chat hook.
 */
export function useVectorStore() {
  const [schemaData, setSchemaData] = useState({});   // { sheetName: [{tableName, columns}] }
  const [schemaText, setSchemaText] = useState("");   // full DDL-style text for system prompt
  const [stats, setStats] = useState({ sheets: 0, tables: 0, columns: 0 });
  const [isIndexing, setIsIndexing] = useState(false);
  const [indexError, setIndexError] = useState(null);

  // In-memory vector index: [{ chunk: string, tableName: string, vector: number[] }]
  const vectorIndex = useRef([]);

  const ingestExcel = useCallback(async (workbook) => {
    setIsIndexing(true);
    setIndexError(null);
    vectorIndex.current = [];

    try {
      // ── Step 1: Parse ──────────────────────────────────────────────
      const parsed = parseExcelWorkbook(workbook);
      setSchemaData(parsed);

      let totalTables = 0;
      let totalCols = 0;
      Object.values(parsed).forEach((tables) => {
        totalTables += tables.length;
        tables.forEach((t) => (totalCols += t.columns.length));
      });
      setStats({ sheets: Object.keys(parsed).length, tables: totalTables, columns: totalCols });

      // ── Step 2: Build schema text (for LLM system prompt) ──────────
      const fullText = buildSchemaText(parsed);
      setSchemaText(fullText);

      // ── Step 3: Build chunks (one per table) ───────────────────────
      const chunks = buildChunks(parsed);
      // ── Step 4: Send chunks to backend to embed + store in ChromaDB ─
      try {
        const res = await fetch("/api/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chunks }),
        });
        if (!res.ok) {
          const body = await res.text();
          throw new Error(`ingest failed: ${res.status} ${body}`);
        }
      } catch (e) {
        throw e;
      }
    } catch (err) {
      console.error("Ingestion error:", err);
      setIndexError(err.message);
    } finally {
      setIsIndexing(false);
    }
  }, []);

  /**
   * similaritySearch
   * Embeds the query text with gte-large, then ranks stored chunks by cosine similarity.
   * Returns top-k chunks sorted by relevance.
   */
  const similaritySearch = useCallback(async (queryText, topK = 5) => {
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: queryText, topK }),
      });
      if (!res.ok) return [];
      const data = await res.json();
      // map backend results to expected shape
      return data.results.map((r) => ({ chunk: r.chunk, tableName: r.tableName, sheetName: r.sheetName, score: r.distance }));
    } catch (e) {
      console.error("search error", e);
      return [];
    }
  }, []);

  return {
    schemaData,
    schemaText,
    stats,
    isIndexing,
    indexError,
    ingestExcel,
    similaritySearch,
  };
}
