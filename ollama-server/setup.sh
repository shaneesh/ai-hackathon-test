#!/usr/bin/env bash
# ============================================================
# setup.sh — Pull required models into Ollama
# Run once before starting the app.
# ============================================================
set -e

echo "==> Checking Ollama is installed..."
if ! command -v ollama &>/dev/null; then
  echo "ERROR: Ollama not found. Install from https://ollama.com"
  exit 1
fi

echo "==> Pulling gte-large (embedding model)..."
ollama pull gte-large

echo "==> Pulling Qwen coder (SQL generation model)..."
ollama pull qwen-2.5.1-coder-it:latest

echo ""
echo "==> Creating custom Qwen modelfile with SQL system prompt..."
ollama create db-query-assistant -f ./Modelfile

echo ""
echo "✓ Setup complete. Models ready:"
ollama list

echo ""
echo "==> Start Ollama server with:"
echo "    ollama serve"
echo ""
echo "==> Then in a separate terminal, start the React app:"
echo "    cd .. && npm install && npm run dev"
