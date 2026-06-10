import { useState, useCallback } from "react";
import { DIALECT_LABELS } from "../utils/constants";

/**
 * useChat
 *
 * Manages conversation state and the RAG-augmented query flow:
 *  1. Embed user question → retrieve top-k schema chunks (via similaritySearch)
 *  2. Build a grounded prompt: dialect instructions + retrieved schema + question
 *  3. Stream response from Qwen2.5-Coder via Ollama /api/generate
 */
export function useChat({ schemaText, similaritySearch, dialect }) {
  const [messages, setMessages] = useState([]);
  const [isThinking, setIsThinking] = useState(false);

  const appendMessage = useCallback((role, content) => {
    setMessages((prev) => [
      ...prev,
      { id: Date.now() + Math.random(), role, content, ts: new Date() },
    ]);
  }, []);

  const updateLastAssistant = useCallback((content) => {
    setMessages((prev) => {
      const copy = [...prev];
      const last = copy[copy.length - 1];
      if (last && last.role === "assistant") {
        copy[copy.length - 1] = { ...last, content };
      }
      return copy;
    });
  }, []);

  const sendMessage = useCallback(
    async (userText) => {
      if (!userText.trim() || isThinking) return;

      appendMessage("user", userText);
      setIsThinking(true);

      // Seed a streaming placeholder
      const placeholderId = Date.now();
      setMessages((prev) => [
        ...prev,
        { id: placeholderId, role: "assistant", content: "", ts: new Date(), streaming: true },
      ]);

      try {
        // ── RAG: retrieve relevant schema chunks ──────────────────────
        let contextChunks = [];
        if (schemaText) {
          const results = await similaritySearch(userText, 5);
          contextChunks = results.map((r) => r.chunk);
        }

        const dialectLabel = DIALECT_LABELS[dialect] || dialect;
        const retrievedContext =
          contextChunks.length > 0
            ? contextChunks.join("\n\n")
            : schemaText || "No schema loaded.";

        // ── Build system prompt ───────────────────────────────────────
        const systemPrompt = `You are an expert ${dialectLabel} SQL assistant helping a software testing team.

DATABASE SCHEMA (retrieved from spec):
\`\`\`sql
${retrievedContext}
\`\`\`

RULES:
1. Write valid ${dialectLabel} syntax only.
2. Use ONLY the table and column names shown in the schema above. Never invent names.
3. Always respond in this format:
   - One sentence explaining what the query does
   - The SQL in a \`\`\`sql code block
   - Optional: note any NULLs, JOINs, indexes, or dialect-specific caveats
4. If the question is ambiguous, state your assumption before the query.
5. If the schema is missing for what was asked, say so clearly.`;

        // ── Stream generation from backend SSE endpoint ────────────────
        const res = await fetch("/api/generate_stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: userText, dialect, topK: 5 }),
        });

        if (!res.ok) {
          const body = await res.text();
          throw new Error(`generate failed: ${res.status} ${body}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // SSE events are separated by double-newline
          const parts = buffer.split("\n\n");
          buffer = parts.pop();

          for (const part of parts) {
            if (!part.trim()) continue;
            const lines = part.split("\n");
            // handle error event
            if (lines[0].startsWith("event: error")) {
              const errMsg = lines.slice(1).map((l) => l.replace(/^data:\s*/, "")).join("\n");
              throw new Error(errMsg);
            }

            const dataLines = lines.filter((l) => l.startsWith("data:")).map((l) => l.replace(/^data:\s*/, ""));
            const token = dataLines.join("\n");

            // append token to streaming assistant message
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last && last.streaming) {
                copy[copy.length - 1] = { ...last, content: (last.content || "") + token };
              }
              return copy;
            });
          }
        }

        // mark streaming done
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.streaming) {
            copy[copy.length - 1] = { ...last, streaming: false };
          }
          return copy;
        });
      } catch (err) {
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.streaming) {
            copy[copy.length - 1] = {
              ...last,
              content: `⚠ Error: ${err.message}\n\nMake sure Ollama is running:\n\`\`\`\nollama serve\n\`\`\``,
              streaming: false,
              error: true,
            };
          }
          return copy;
        });
      } finally {
        setIsThinking(false);
      }
    },
    [appendMessage, dialect, isThinking, schemaText, similaritySearch]
  );

  const clearChat = useCallback(() => setMessages([]), []);

  return { messages, isThinking, sendMessage, clearChat };
}
