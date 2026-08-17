#!/usr/bin/env fish
set -l ROOT (dirname (realpath (status --current-filename)))
cd "$ROOT"

# --- Load .env into the environment for all child processes --------------
if test -f "$ROOT/.env"
    for line in (grep -v '^\s*#' "$ROOT/.env" | grep '=')
        set -l key (string split -m1 '=' -- "$line")[1]
        set -l val (string split -m1 '=' -- "$line")[2]
        string trim -- "$key" | read key
        string trim -- "$val" | read val
        if test -n "$key"
            set -gx "$key" "$val"
        end
    end
else
    echo "WARNING: no .env found. Copy .env.example to .env and fill it in."
end

echo "Starting JARVIS stack from $ROOT ..."

# --- 1. Web search backend (SearXNG) -------------------------------------
set -x SEARXNG_SETTINGS_PATH "$ROOT/searxng/settings.yml"
cd "$ROOT/searxng/searxng-src"
"$ROOT/searxng/searx-pyenv/bin/python" -m searx.webapp > /tmp/jarvis-searxng.log 2>&1 &
disown
cd "$ROOT"

# --- 2. Wake-word listener (hey jarvis) -----------------------------------
"$ROOT/.venv/bin/python" ./wake/script.py > /tmp/jarvis-wake.log 2>&1 &
disown

# --- 3. STT server ---------------------------------------------------------
"$ROOT/.venv/bin/python" ./stt/server.py > /tmp/jarvis-stt.log 2>&1 &
disown

# --- 4. TTS server ---------------------------------------------------------2
"$ROOT/.venv/bin/python" ./tts/server.py > /tmp/jarvis-tts.log 2>&1 &
disown

# --- 5. JARVIS (interactive CLI, stays in the foreground) ------------------
node ./llm/script.js
