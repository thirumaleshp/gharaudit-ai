#!/usr/bin/env bash
set -euo pipefail

LISTEN_PORT="${PORT:-8080}"

sed "s/__PORT__/${LISTEN_PORT}/g" /etc/nginx/conf.d/default.conf.template > /etc/nginx/conf.d/default.conf

(
  cd /app/backend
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
