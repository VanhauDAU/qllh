#!/usr/bin/env bash
set -euo pipefail

nohup pnpm --filter @qllh/backend start > worker.log 2>&1 &
worker_pid=$!
for _ in $(seq 1 60); do
  if curl --fail --silent http://127.0.0.1:3001/ >/dev/null; then
    exit 0
  fi
  kill -0 "$worker_pid" 2>/dev/null || break
  sleep 1
done
cat worker.log
exit 1
