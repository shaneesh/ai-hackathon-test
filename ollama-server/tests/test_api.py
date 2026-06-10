import json
import pytest
from flask import url_for

import app as server


class DummyCollection:
    def __init__(self):
        self.docs = []
        self.metas = []
        self.ids = []
        self.embs = []

    def add(self, ids, documents, metadatas, embeddings):
        self.ids.extend(ids)
        self.docs.extend(documents)
        self.metas.extend(metadatas)
        self.embs.extend(embeddings)

    def query(self, query_embeddings, n_results=5, include=None):
        # naive: return first n_results docs with dummy distances
        docs = self.docs[:n_results]
        metas = self.metas[:n_results]
        dists = [0.1 + i * 0.01 for i in range(len(docs))]
        return {"documents": [docs], "metadatas": [metas], "distances": [dists]}


@pytest.fixture(autouse=True)
def patch_env(monkeypatch, tmp_path):
    # Replace the real Chroma collection with a dummy in-memory one
    dummy = DummyCollection()
    monkeypatch.setattr(server, "collection", dummy)

    # Patch ollama_embed to return a fixed-length vector
    def fake_embed(text):
        return [0.01] * 8  # short vector for tests

    monkeypatch.setattr(server, "ollama_embed", fake_embed)

    def fake_generate(prompt, options=None):
        return "Explanation: returns rows.\n```sql\nSELECT * FROM test;\n```"

    monkeypatch.setattr(server, "ollama_generate", fake_generate)

    yield


def test_ingest_endpoint(client):
    chunks = [
        {"text": "CREATE TABLE test (id INT, name TEXT)", "tableName": "test", "sheetName": "sheet1"}
    ]
    res = client.post("/api/ingest", json={"chunks": chunks})
    assert res.status_code == 200
    data = res.get_json()
    assert data["ok"] is True
    assert data["count"] == 1


def test_search_endpoint(client):
    # First ingest
    server.collection.add(ids=["1"], documents=["CREATE TABLE test (id INT)"] , metadatas=[{"tableName":"test","sheetName":"s1"}], embeddings=[[0.1]])
    res = client.post("/api/search", json={"query": "show me rows", "topK": 1})
    assert res.status_code == 200
    data = res.get_json()
    assert "results" in data
    assert len(data["results"]) == 1
    assert data["results"][0]["tableName"] == "test"


def test_generate_endpoint(client):
    # ensure collection has a doc
    server.collection.add(ids=["1"], documents=["CREATE TABLE test (id INT)"] , metadatas=[{"tableName":"test","sheetName":"s1"}], embeddings=[[0.1]])
    res = client.post("/api/generate", json={"question": "list all", "dialect": "mysql", "topK": 1})
    assert res.status_code == 200
    data = res.get_json()
    assert "response" in data
    assert "SELECT" in data["response"].upper()
