/**
 * ollamaClient.js
 *
 * All communication with the local Ollama server.
 * Ollama default: http://localhost:11434
 *
 * Models used:
 *   - gte-large          → /api/embeddings  (1024-dim vectors)
 *   - qwen2.5-coder:7b   → /api/generate    (streaming SQL generation)
 */

const OLLAMA_BASE = import.meta.env.VITE_OLLAMA_URL || "http://localhost:11434";
const EMBED_MODEL = import.meta.env.VITE_EMBED_MODEL || "gte-large";
const GEN_MODEL   = import.meta.env.VITE_GEN_MODEL   || "qwen2.5-coder:7b";

// ── Embeddings ──────────────────────────────────────────────────────────────

/**
 * embedText
 * Calls Ollama /api/embeddings with gte-large.
 * Returns a float32 array (1024 dims for gte-large).
 */
export async function embedText(text) {
  const res = await fetch(`${OLLAMA_BASE}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: EMBED_MODEL,
      prompt: text,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Ollama embeddings error ${res.status}: ${body}`);
  }

  const data = await res.json();

  if (!data.embedding || !Array.isArray(data.embedding)) {
    throw new Error("Ollama returned no embedding vector. Is gte-large pulled?");
  }

  return data.embedding;
}

// ── SQL Generation (streaming) ──────────────────────────────────────────────

/**
 * generateSQL
 * Streams tokens from Qwen2.5-Coder via Ollama /api/generate.
 * Calls onToken(string) for each streamed token.
 *
 * Ollama streams newline-delimited JSON objects:
 *   { "model": "...", "response": "token", "done": false }
 *   { "model": "...", "response": "", "done": true }
 */
export async function generateSQL(systemPrompt, userPrompt, onToken) {
  const fullPrompt = `${systemPrompt}\n\n### User question:\n${userPrompt}\n\n### Response:`;

  const res = await fetch(`${OLLAMA_BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: GEN_MODEL,
      prompt: fullPrompt,
      stream: true,
      options: {
        temperature: 0.1,       // low temp for deterministic SQL
        top_p: 0.9,
        repeat_penalty: 1.1,
        num_predict: 1024,
      },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Ollama generate error ${res.status}: ${body}`);
  }

  // Read the NDJSON stream
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop(); // keep incomplete line in buffer

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const obj = JSON.parse(line);
        if (obj.response) {
          onToken(obj.response);
        }
        if (obj.done) return;
      } catch {
        // malformed chunk — skip
      }
    }
  }
}

// ── Vector math ─────────────────────────────────────────────────────────────

/**
 * cosineSimilarity
 * Returns similarity score between two float vectors (-1 to 1).
 * Optimised for the common case where both vectors have the same length.
 */
export function cosineSimilarity(a, b) {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot   += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
