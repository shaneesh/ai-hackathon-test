#!/usr/bin/env python3
"""
test_ollama.py — Verify both models are working before running the app.

Usage:
    python3 test_ollama.py

Requirements:
    pip install requests
"""

import json
import sys
import requests

OLLAMA_BASE = "http://localhost:11434"
EMBED_MODEL  = "gte-large"
GEN_MODEL    = "qwen-2.5.1-coder-it:latest"

def check_server():
    print("1. Checking Ollama server...")
    try:
        r = requests.get(f"{OLLAMA_BASE}/api/tags", timeout=5)
        r.raise_for_status()
        models = [m["name"] for m in r.json().get("models", [])]
        print(f"   ✓ Ollama running. Available models: {models}")
        return models
    except Exception as e:
        print(f"   ✗ Cannot reach Ollama at {OLLAMA_BASE}: {e}")
        print("   Run: ollama serve")
        sys.exit(1)

def check_embed(models):
    print(f"\n2. Testing embedding model ({EMBED_MODEL})...")
    if not any(EMBED_MODEL in m for m in models):
        print(f"   ✗ {EMBED_MODEL} not found. Run: ollama pull {EMBED_MODEL}")
        return False

    try:
        r = requests.post(
            f"{OLLAMA_BASE}/api/embeddings",
            json={"model": EMBED_MODEL, "prompt": "SELECT * FROM accounts"},
            timeout=30,
        )
        r.raise_for_status()
        vec = r.json().get("embedding", [])
        print(f"   ✓ Embedding OK — vector dims: {len(vec)}")
        return True
    except Exception as e:
        print(f"   ✗ Embedding failed: {e}")
        return False

def check_generate(models):
    print(f"\n3. Testing generation model ({GEN_MODEL})...")
    # accept any installed Qwen coder variant (flexible matching)
    if not any("qwen" in m and "coder" in m for m in models):
        print(f"   ✗ {GEN_MODEL} not found. Run: ollama pull {GEN_MODEL}")
        return False

    prompt = """You are a MySQL SQL assistant.

DATABASE SCHEMA:
CREATE TABLE accounts (
  id INT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  balance DECIMAL(15,2)
);

### User question:
Show all accounts with a balance above 1000.

### Response:"""

    try:
        full = ""
        with requests.post(
            f"{OLLAMA_BASE}/api/generate",
            json={"model": "qwen-2.5.1-coder-it:latest", "prompt": prompt, "stream": True, "options": {"temperature": 0.1}},
            stream=True,
            timeout=60,
        ) as r:
            r.raise_for_status()
            for line in r.iter_lines():
                if line:
                    obj = json.loads(line)
                    full += obj.get("response", "")
                    if obj.get("done"):
                        break

        # Check it contains a SELECT
        if "SELECT" in full.upper():
            print(f"   ✓ Generation OK — model produced SQL:")
            print(f"\n{'='*50}")
            print(full.strip())
            print(f"{'='*50}\n")
            return True
        else:
            print(f"   ⚠ Model responded but no SQL detected:\n{full[:300]}")
            return False
    except Exception as e:
        print(f"   ✗ Generation failed: {e}")
        return False

def check_gte_dims(models):
    """gte-large should produce 1024-dim vectors. Warn if different."""
    if not any(EMBED_MODEL in m for m in models):
        return
    r = requests.post(
        f"{OLLAMA_BASE}/api/embeddings",
        json={"model": EMBED_MODEL, "prompt": "test"},
        timeout=30,
    )
    dims = len(r.json().get("embedding", []))
    if dims != 1024:
        print(f"\n   ⚠ WARNING: gte-large returned {dims}-dim vectors (expected 1024).")
        print("   This may be a different gte variant. The app will still work.")

if __name__ == "__main__":
    print("=" * 50)
    print("Ollama Model Verification")
    print("=" * 50)

    models = check_server()
    embed_ok = check_embed(models)
    gen_ok   = check_generate(models)

    if embed_ok:
        check_gte_dims(models)

    print("\n" + "=" * 50)
    if embed_ok and gen_ok:
        print("✓ All checks passed. Start the React app:")
        print("  cd .. && npm install && npm run dev")
    else:
        print("✗ Some checks failed. Fix the issues above before running the app.")
    print("=" * 50)
