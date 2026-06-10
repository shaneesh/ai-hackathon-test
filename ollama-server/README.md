# DB Query RAG Assistant — Ollama Server

Local SLM setup for the RAG assistant.

## Models used
- `gte-large` → embeddings (1024-dim vectors)
- `qwen-2.5.1-coder-it:latest` → SQL generation

## Setup (run once)

```bash
chmod +x setup.sh
./setup.sh
```

This pulls both models and creates the custom `db-query-assistant` modelfile.

## Start Ollama with CORS enabled

```bash
export $(cat ollama-cors.env | xargs)
ollama serve
```

## Verify models work

```bash
python3 test_ollama.py
```

## Files
| File | Purpose |
|---|---|
| `Modelfile` | Custom Qwen model with SQL system prompt, temp=0.1 |
| `setup.sh` | Pull models + build custom modelfile |
| `ollama-cors.env` | CORS + host env vars |
| `test_ollama.py` | Smoke-test both models |

## Running the Flask helper server

This repository provides a small Flask server that hosts three helper endpoints used by the React app:

- `POST /api/ingest` — accepts `{ chunks: [{text, tableName, sheetName}] }`, embeds chunks via Ollama and stores them in ChromaDB
- `POST /api/search` — accepts `{ query, topK }`, embeds the query and returns top-k similar schema chunks from ChromaDB
- `POST /api/generate` — accepts `{ question, dialect, topK }`, retrieves top-k chunks and calls Ollama to generate SQL (returns the generated text)

Install Python deps and run the server:

```bash
cd ollama-server
python -m venv .venv
source .venv/bin/activate    # on Windows: .venv\Scripts\activate
pip install -r requirements.txt
export OLLAMA_BASE=http://localhost:11434
python app.py
```

The server listens on port 5001 by default.

## Tests

Unit tests live under `tests/` and use `pytest`. Tests monkeypatch Ollama and the Chroma collection so they can run offline.

Run tests:

```bash
cd ollama-server
. .venv/bin/activate   # Windows: .venv\Scripts\activate
pytest -q
```
