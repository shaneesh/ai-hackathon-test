import os
import uuid
import requests
import json
import logging
import traceback
from flask import Flask, request, jsonify, Response

import chromadb

OLLAMA_BASE = os.environ.get("OLLAMA_BASE", "http://localhost:11434")
EMBED_MODEL = os.environ.get("EMBED_MODEL", "gte-large")
GEN_MODEL = os.environ.get("GEN_MODEL", "qwen-2.5.1-coder-it:latest")

app = Flask(__name__)

# basic logging to console for easier debugging
logging.basicConfig(level=logging.INFO)
app.logger.setLevel(logging.INFO)

# Chroma client (persisted to ./chroma_db) — use new persistent client API
chroma_client = chromadb.PersistentClient(path="./chroma_db")
collection = chroma_client.get_or_create_collection(name="schemas")


def ollama_embed(text):
    r = requests.post(
        f"{OLLAMA_BASE}/api/embeddings",
        json={"model": EMBED_MODEL, "prompt": text},
        timeout=30,
    )
    r.raise_for_status()
    data = r.json()
    return data.get("embedding")


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"ok": True, "service": "ollama-helper"})


def ollama_generate(prompt, options=None):
    payload = {"model": GEN_MODEL, "prompt": prompt, "stream": True}
    if options:
        payload["options"] = options

    # Stream NDJSON responses from Ollama and concatenate the "response" fields.
    try:
        with requests.post(f"{OLLAMA_BASE}/api/generate", json=payload, stream=True, timeout=300) as r:
            r.raise_for_status()
            full = ""
            for line in r.iter_lines():
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                except Exception:
                    # ignore malformed lines
                    continue
                token = obj.get("response", "")
                full += token
                if obj.get("done"):
                    break
            return full
    except Exception as e:
        # propagate exception to caller
        raise


@app.route("/api/ingest", methods=["POST"])
def ingest():
    """Accepts JSON: { chunks: [{ text, tableName, sheetName }] }
    Embeds chunks via Ollama and stores them in Chroma.
    """
    payload = request.get_json()
    chunks = payload.get("chunks", [])
    if not chunks:
        return jsonify({"error": "no chunks provided"}), 400

    ids = []
    docs = []
    metadatas = []
    embeddings = []

    for c in chunks:
        text = c.get("text")
        tid = str(uuid.uuid4())
        try:
            vec = ollama_embed(text)
        except Exception as e:
            # log full traceback for debugging
            app.logger.error("Embedding failed for chunk: %s", text)
            app.logger.error(traceback.format_exc())
            return jsonify({"error": f"embedding failed: {e}"}), 500

        ids.append(tid)
        docs.append(text)
        metadatas.append({"tableName": c.get("tableName"), "sheetName": c.get("sheetName")})
        embeddings.append(vec)

    # Upsert into Chroma
    collection.add(ids=ids, documents=docs, metadatas=metadatas, embeddings=embeddings)

    return jsonify({"ok": True, "count": len(ids)})


@app.route("/api/search", methods=["POST"])
def search():
    data = request.get_json()
    query = data.get("query")
    topK = int(data.get("topK", 5))
    if not query:
        return jsonify({"error": "no query"}), 400

    try:
        qvec = ollama_embed(query)
    except Exception as e:
        app.logger.error("Embedding failed for query: %s", query)
        app.logger.error(traceback.format_exc())
        return jsonify({"error": f"embedding failed: {e}"}), 500

    results = collection.query(query_embeddings=[qvec], n_results=topK, include=['documents','metadatas','distances'])

    out = []
    docs = results.get('documents', [[]])[0]
    metas = results.get('metadatas', [[]])[0]
    dists = results.get('distances', [[]])[0]
    for doc, meta, dist in zip(docs, metas, dists):
        out.append({"chunk": doc, "tableName": meta.get('tableName'), "sheetName": meta.get('sheetName'), "distance": dist})

    return jsonify({"results": out})


@app.route("/api/generate", methods=["POST"])
def generate():
    data = request.get_json()
    question = data.get("question")
    dialect = data.get("dialect", "mysql")
    topK = int(data.get("topK", 5))

    if not question:
        return jsonify({"error": "no question"}), 400

    # Retrieve topK schema chunks
    try:
        qvec = ollama_embed(question)
        results = collection.query(query_embeddings=[qvec], n_results=topK, include=['documents','metadatas'])
    except Exception as e:
        app.logger.error("Retrieval/generation failed for question: %s", question)
        app.logger.error(traceback.format_exc())
        return jsonify({"error": f"retrieval/embedding failed: {e}"}), 500

    docs = results.get('documents', [[]])[0]

    retrievedContext = "\n\n".join(docs) if docs else "No schema loaded."

    systemPrompt = f"You are an expert {dialect} SQL assistant helping a software testing team.\n\nDATABASE SCHEMA (retrieved from spec):\n```sql\n{retrievedContext}\n```\n\nRULES:\n1. Write valid {dialect} syntax only.\n2. Use ONLY the table and column names shown in the schema above. Never invent names.\n3. Always respond in this format:\n   - One sentence explaining what the query does\n   - The SQL in a ```sql code block\n   - Optional: note any NULLs, JOINs, indexes, or dialect-specific caveats\n4. If the question is ambiguous, state your assumption before the query.\n5. If the schema is missing for what was asked, say so clearly.\n\n### User question:\n{question}\n\n### Response:"

    try:
        resp = ollama_generate(systemPrompt, options={"temperature": 0.1, "num_predict": 1024})
        return jsonify({"response": resp})
    except Exception as e:
        return jsonify({"error": f"generation failed: {e}"}), 500


@app.route("/api/generate_stream", methods=["POST"])
def generate_stream():
    data = request.get_json()
    question = data.get("question")
    dialect = data.get("dialect", "mysql")
    topK = int(data.get("topK", 5))

    if not question:
        return jsonify({"error": "no question"}), 400

    try:
        qvec = ollama_embed(question)
        results = collection.query(query_embeddings=[qvec], n_results=topK, include=['documents','metadatas'])
    except Exception as e:
        app.logger.error("Retrieval/generation failed for question: %s", question)
        app.logger.error(traceback.format_exc())
        return jsonify({"error": f"retrieval/embedding failed: {e}"}), 500

    docs = results.get('documents', [[]])[0]
    retrievedContext = "\n\n".join(docs) if docs else "No schema loaded."

    systemPrompt = f"You are an expert {dialect} SQL assistant helping a software testing team.\n\nDATABASE SCHEMA (retrieved from spec):\n```sql\n{retrievedContext}\n```\n\nRULES:\n1. Write valid {dialect} syntax only.\n2. Use ONLY the table and column names shown in the schema above. Never invent names.\n3. Always respond in this format:\n   - One sentence explaining what the query does\n   - The SQL in a ```sql code block\n   - Optional: note any NULLs, JOINs, indexes, or dialect-specific caveats\n4. If the question is ambiguous, state your assumption before the query.\n5. If the schema is missing for what was asked, say so clearly.\n\n### User question:\n{question}\n\n### Response:"

    payload = {"model": GEN_MODEL, "prompt": systemPrompt, "stream": True, "options": {"temperature": 0.1, "num_predict": 1024}}

    def event_stream():
        try:
            with requests.post(f"{OLLAMA_BASE}/api/generate", json=payload, stream=True, timeout=300) as r:
                r.raise_for_status()
                for line in r.iter_lines():
                    if not line:
                        continue
                    try:
                        obj = json.loads(line)
                    except Exception:
                        continue
                    token = obj.get("response", "")
                    if token:
                        # Emit token as SSE data (preserve newlines)
                        for tl in token.splitlines():
                            yield f"data: {tl}\n"
                        # If token ends with newline, emit an empty data line to preserve it
                        if token.endswith("\n"):
                            yield "data: \n"
                        yield "\n"
                    if obj.get("done"):
                        break
        except Exception as e:
            app.logger.error("Streaming generation error: %s", e)
            yield f"event: error\ndata: {str(e)}\n\n"

    return Response(event_stream(), content_type="text/event-stream")


if __name__ == '__main__':
    port = int(os.environ.get("PORT", 5001))
    app.run(host='0.0.0.0', port=port)
