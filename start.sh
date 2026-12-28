#!/usr/bin/env bash
set -euo pipefail

LISTEN_PORT="${PORT:-8080}"

sed "s/__PORT__/${LISTEN_PORT}/g" /etc/nginx/conf.d/default.conf.template > /etc/nginx/conf.d/default.conf

(
  cd /app/backend
  export PYTHONPATH=/app/backend
  exec uvicorn app.main:app --host 127.0.0.1 --port 8000
) &
BACKEND_PID=$!

(
  cd /app/frontend
  export HOSTNAME=127.0.0.1
  export PORT=3000
  exec node server.js
) &
FRONTEND_PID=$!

# Wait for both FastAPI (:8000) and Next.js (:3000) before opening Nginx (:8080)
# so Cloud Run keeps full startup CPU until both upstreams are ready.
python3 - <<'PY'
import sys, time, urllib.request

targets = ["http://127.0.0.1:8000/api/health", "http://127.0.0.1:3000/"]
deadline = time.time() + 90
ready = set()
while time.time() < deadline and len(ready) < len(targets):
    for url in targets:
        if url in ready:
            continue
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status < 500:
                    ready.add(url)
                    print(f"[start.sh] Ready: {url} ({resp.status})", flush=True)
        except Exception:
            pass
    if len(ready) < len(targets):
        time.sleep(0.5)

if len(ready) < len(targets):
    missing = [u for u in targets if u not in ready]
    print(f"[start.sh] ERROR: Timed out waiting for upstreams: {missing}", file=sys.stderr, flush=True)
    sys.exit(1)
PY

nginx -g "daemon off;" &
NGINX_PID=$!

cleanup() {
  kill -TERM "${NGINX_PID}" "${FRONTEND_PID}" "${BACKEND_PID}" 2>/dev/null || true
  wait "${NGINX_PID}" "${FRONTEND_PID}" "${BACKEND_PID}" 2>/dev/null || true
}

trap cleanup SIGTERM SIGINT

wait -n "${NGINX_PID}" "${FRONTEND_PID}" "${BACKEND_PID}"
EXIT_CODE=$?
cleanup
exit "${EXIT_CODE}"
