Windows / WSL quick setup
=========================

Prerequisites:
- Install Ollama (https://ollama.com) and ensure `ollama` is on your PATH.
- For Windows: use WSL (recommended) or Git Bash to run `setup.sh`.

Steps (WSL / Git Bash):

1. Create and activate a Python virtual environment:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1   # PowerShell
# or in cmd: .venv\Scripts\activate
# or in WSL/Bash: source .venv/bin/activate
```

2. Install Python deps:

```bash
pip install -r requirements.txt
```

3. Pull models and build the custom modelfile (requires `ollama` and bash):

```bash
chmod +x setup.sh
./setup.sh
```

On Windows without WSL/Git Bash: open a WSL terminal or use Git Bash to run `setup.sh`.

4. Start Ollama with CORS env (from this folder):

```bash
export $(cat ollama-cors.env | xargs)   # WSL/Git Bash
ollama serve
```

5. In another terminal (with the venv activated), run the verification test:

```bash
python test_ollama.py
```

Notes:
- `test_ollama.py` contacts Ollama at `http://localhost:11434` by default.
- If Ollama binds to a different host/port, update `OLLAMA_BASE` in `test_ollama.py`.
- If `gte-large` returns a different embedding size, the test prints a warning but may still work.
