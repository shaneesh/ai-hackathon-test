import { useEffect, useRef, useState } from "react";

export default function ChatPanel({ messages, isThinking, hasSchema, dialect, onSend, onClear, schemaData }) {
  const [input, setInput] = useState("");
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);

  // Auto-scroll on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    const text = input.trim();
    if (!text) return;
    onSend(text);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInputChange = (e) => {
    setInput(e.target.value);
    e.target.style.height = "auto";
    e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
  };

  // Hint chips from actual table names
  const allTables = Object.values(schemaData).flat().map((t) => t.tableName);
  const hints = allTables.length >= 2
    ? [
        `Show all columns in ${allTables[0]}`,
        `Join ${allTables[0]} with ${allTables[1]}`,
        `Count distinct values in ${allTables[0]}`,
      ]
    : allTables.length === 1
    ? [
        `Show all columns in ${allTables[0]}`,
        `Count rows in ${allTables[0]}`,
        `Find ${allTables[0]} where a column is null`,
      ]
    : [];

  return (
    <main className="panel-right">
      <header className="chat-header">
        <span className="chat-title">Query Assistant</span>
        <div className="header-actions">
          <span className={`status-pill ${hasSchema ? "ready" : "idle"}`}>
            {isThinking ? "generating…" : hasSchema ? "schema ready" : "no schema"}
          </span>
          {messages.length > 0 && (
            <button className="btn-clear" onClick={onClear} title="Clear chat">✕ clear</button>
          )}
        </div>
      </header>

      {!hasSchema && messages.length === 0 && (
        <div className="no-schema-banner">
          ⚠ No schema loaded — upload an Excel spec for accurate SQL generation
        </div>
      )}

      <div className="messages">
        {messages.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">⌘</div>
            <p>Upload a DB spec, then ask questions<br />in plain English to generate SQL</p>
            {hints.length > 0 && (
              <div className="hint-chips">
                {hints.map((h) => (
                  <button key={h} className="hint-chip" onClick={() => onSend(h)}>{h}</button>
                ))}
              </div>
            )}
          </div>
        ) : (
          messages.map((msg) => (
            <MessageBubble key={msg.id} msg={msg} />
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Hint chips when there are messages but schema just loaded */}
      {messages.length > 0 && hints.length > 0 && !isThinking && (
        <div className="chips-row">
          {hints.map((h) => (
            <button key={h} className="hint-chip-sm" onClick={() => onSend(h)}>{h}</button>
          ))}
        </div>
      )}

      <div className="input-bar">
        <textarea
          ref={textareaRef}
          className="chat-input"
          placeholder={hasSchema ? "Ask about your database…" : "Upload a spec first, then ask…"}
          value={input}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          rows={1}
          disabled={isThinking}
        />
        <button
          className="send-btn"
          onClick={handleSend}
          disabled={isThinking || !input.trim()}
        >
          →
        </button>
      </div>
    </main>
  );
}

// ── Message Bubble ────────────────────────────────────────────────────────────

function MessageBubble({ msg }) {
  if (msg.role === "user") {
    return (
      <div className="msg msg-user">
        <div className="bubble bubble-user">{msg.content}</div>
        <span className="msg-time">{formatTime(msg.ts)}</span>
      </div>
    );
  }

  // Assistant: parse SQL blocks out of the content
  const parts = parseAssistantContent(msg.content);

  return (
    <div className={`msg msg-assistant${msg.streaming ? " streaming" : ""}${msg.error ? " error" : ""}`}>
      <div className="bubble bubble-assistant">
        {parts.map((part, i) =>
          part.type === "sql" ? (
            <SQLBlock key={i} sql={part.content} />
          ) : (
            <p key={i} className="prose-part">{part.content}</p>
          )
        )}
        {msg.streaming && <span className="cursor-blink">▋</span>}
      </div>
      <span className="msg-time">{formatTime(msg.ts)}</span>
    </div>
  );
}

function SQLBlock({ sql }) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard.writeText(sql).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="sql-block">
      <button className="copy-btn" onClick={copy}>{copied ? "✓ copied" : "copy"}</button>
      <code dangerouslySetInnerHTML={{ __html: highlightSQL(sql) }} />
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseAssistantContent(text) {
  const parts = [];
  const regex = /```sql([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const prose = text.slice(lastIndex, match.index).trim();
      if (prose) parts.push({ type: "text", content: prose });
    }
    parts.push({ type: "sql", content: match[1].trim() });
    lastIndex = regex.lastIndex;
  }

  const remaining = text.slice(lastIndex).trim();
  if (remaining) parts.push({ type: "text", content: remaining });

  return parts.length ? parts : [{ type: "text", content: text }];
}

function highlightSQL(sql) {
  const esc = sql
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return esc
    .replace(
      /\b(SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|OUTER|CROSS|FULL|ON|GROUP\s+BY|ORDER\s+BY|HAVING|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|INDEX|VIEW|DROP|ALTER|ADD|COLUMN|PRIMARY\s+KEY|FOREIGN\s+KEY|REFERENCES|NOT\s+NULL|UNIQUE|DEFAULT|AS|AND|OR|IN|LIKE|BETWEEN|IS\s+NULL|IS\s+NOT\s+NULL|CASE|WHEN|THEN|ELSE|END|DISTINCT|LIMIT|OFFSET|TOP|WITH|UNION|ALL|EXISTS|OVER|PARTITION\s+BY|ROWS|RANGE|FETCH|NEXT|ONLY|ROWNUM|CONNECT\s+BY)\b/gi,
      (m) => `<span class="sql-kw">${m}</span>`
    )
    .replace(
      /\b(COUNT|SUM|AVG|MIN|MAX|COALESCE|NULLIF|CAST|CONVERT|ISNULL|NVL|TRIM|UPPER|LOWER|LENGTH|SUBSTR|SUBSTRING|REPLACE|DATEADD|DATEDIFF|GETDATE|NOW|SYSDATE|TO_DATE|TO_CHAR|EXTRACT|ROUND|FLOOR|CEIL|ABS|RANK|ROW_NUMBER|DENSE_RANK|LAG|LEAD)\b/gi,
      (m) => `<span class="sql-fn">${m}</span>`
    )
    .replace(/'[^']*'/g, (m) => `<span class="sql-str">${m}</span>`)
    .replace(/--[^\n]*/g, (m) => `<span class="sql-cm">${m}</span>`);
}

function formatTime(date) {
  if (!date) return "";
  return new Date(date).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
