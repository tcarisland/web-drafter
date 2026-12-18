#!/bin/sh
# Serve Web Drafter on http://localhost:PORT (default 8000). Stop with Ctrl+C.
PORT="${1:-8000}"
cd "$(dirname "$0")" || exit 1
echo "Web Drafter running at http://localhost:$PORT"
exec python3 -m http.server "$PORT" --bind 127.0.0.1
