#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RESTORE_ARCHIVE:?Set RESTORE_ARCHIVE to an explicit .age file}"
: "${AGE_IDENTITY:?Set AGE_IDENTITY to your age key path}"
if [[ "${RESTORE_TO_EMPTY:-}" != yes ]]; then echo 'Restore is restricted to a fresh empty recovery stack. Set RESTORE_TO_EMPTY=yes.' >&2; exit 1; fi
task_restore=$(mktemp -d)
age -d -i "$AGE_IDENTITY" "$RESTORE_ARCHIVE" | tar -xz -C "$task_restore"
compose=(docker compose --env-file backend/.env --env-file frontend/.env -f compose.production.yaml)
"${compose[@]}" up -d db storage
if [[ "$("${compose[@]}" exec -T db psql -U qllh -d qllh -Atc "select count(*) from information_schema.tables where table_schema='public'")" != 0 ]]; then echo 'Database is not empty. Aborting.' >&2; exit 1; fi
"${compose[@]}" stop storage
docker run --rm --volumes-from "$("${compose[@]}" ps -aq storage)" -v "$task_restore:/backup:ro" alpine:3.23 sh -c 'test -z "$(ls -A /data)" && tar xzf /backup/objects.tar.gz -C /data'
"${compose[@]}" exec -T db pg_restore -U qllh -d qllh --exit-on-error < "$task_restore/database.dump"
"${compose[@]}" start storage
echo "Restored into empty stack. Start web and worker after verifying env and health. Temporary files: $task_restore"
