# DB Query RAG Assistant — React App

Schema-aware SQL query generator for testing teams.

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure (optional — defaults work for local Ollama)
cp .env.example .env

# 3. Start dev server
npm run dev
```

Open http://localhost:3000

**Requires Ollama running** — see the `ollama-server` project.

Note: The frontend now delegates embedding, vector storage, retrieval and SQL generation to the helper backend. Start the `ollama-server` (see its README) before using the React app so the `/api/ingest`, `/api/search` and `/api/generate` endpoints are available.

## Stack
- React 18 + Vite
- SheetJS (xlsx) — Excel parsing
- IBM Plex Mono / Sans fonts
- All Ollama calls via `/src/utils/ollamaClient.js`

## Folder structure
```
src/
├── App.jsx                   # Root layout
├── main.jsx                  # Entry point
├── styles.css                # Dark IDE theme
├── hooks/
│   ├── useVectorStore.js     # Ingestion: Excel → embed → vector index
│   └── useChat.js            # Query: embed → retrieve → Qwen → stream
├── components/
│   ├── SchemaPanel.jsx       # Left panel: upload + schema tree
│   └── ChatPanel.jsx         # Right panel: chat + SQL output
└── utils/
    ├── ollamaClient.js       # Ollama API (embeddings + streaming generate)
    ├── excelParser.js        # Multi-sheet Excel parser
    ├── schemaBuilder.js      # Schema → DDL text + embedding chunks
    └── constants.js          # Dialect labels
```
