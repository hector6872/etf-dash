#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

PORT="${PORT:-8000}"
UPDATE=0

for arg in "$@"; do
    case "$arg" in
        -u|--update)
            UPDATE=1
            ;;
        -h|--help)
            echo "Usage: ./dev.sh [--update] [port]"
            echo "  -u, --update   Refresh data.json before starting the server"
            echo "  port           Port to serve on (default: 8000, or PORT env var)"
            exit 0
            ;;
        *)
            if [[ "$arg" =~ ^[0-9]+$ ]]; then
                PORT="$arg"
            else
                echo "Unknown argument: $arg" >&2
                exit 1
            fi
            ;;
    esac
done

if [[ "$UPDATE" -eq 1 || ! -f "data.json" ]]; then
    if [[ ! -x ".venv/bin/python" ]]; then
        echo "Creating virtual environment and installing dependencies..."
        python3 -m venv .venv
        .venv/bin/pip install -q -r requirements.txt
    fi
    echo "Updating data.json..."
    .venv/bin/python update_data.py
fi

echo "Serving etf-dash at http://localhost:${PORT} (Ctrl+C to stop)"
exec python3 -m http.server "$PORT"
