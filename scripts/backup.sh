#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
command -v age >/dev/null || { echo 'Install age; set AGE_RECIPIENT and BACKUP_TARGET.' >&2; exit 1; }
: "${AGE_RECIPIENT:?Set AGE_RECIPIENT}"
: "${BACKUP_TARGET:?Set an off-VPS BACKUP_TARGET (user@host:/directory)}"
task_tmp=$(mktemp -d)
trap 'docker compose --env-file backend/.env --env-file frontend/.env -f compose.production.yaml start storage worker web >/dev/null 2>&1 || true' EXIT
compose=(docker compose --env-file backend/.env --env-file frontend/.env -f compose.production.yaml)
"${compose[@]}" stop web worker
"${compose[@]}" exec -T db pg_dump -U qllh -d qllh --format=custom > "$task_tmp/database.dump"
"${compose[@]}" stop storage
docker run --rm --volumes-from "$("${compose[@]}" ps -aq storage)" -v "$task_tmp:/backup" alpine:3.23 tar czf /backup/objects.tar.gz -C /data .
"${compose[@]}" start storage worker web
tar -C "$task_tmp" -czf - database.dump objects.tar.gz | age -r "$AGE_RECIPIENT" -o "$task_tmp/qllh-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.age"
find "$task_tmp" -name '*.age' -exec scp '{}' "$BACKUP_TARGET" \;
echo "Encrypted backup sent. Temporary plaintext files are in $task_tmp; remove after verifying the remote copy."
