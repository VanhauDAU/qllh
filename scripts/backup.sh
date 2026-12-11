#!/usr/bin/env bash
# Sao lưu production (quy tắc lưu trữ V1, docs/06-deployment/README.md):
# 1. pg_dump PostgreSQL trước (snapshot nhất quán, không cần dừng web/worker);
# 2. chép toàn bộ đối tượng trong bucket R2 bằng rclone (image Docker, đọc
#    S3_* từ backend/.env, chỉ cần quyền đọc bucket);
# 3. nén, mã hóa bằng age, gửi ra kho độc lập ngoài VPS bằng scp;
# 4. ghi kết quả vào BackupRunSummary để trang Admin hiển thị.
# Đối tượng chép sau dump nên có thể thừa tệp mới; tệp thừa được dọn theo vòng đời.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v age >/dev/null || { echo 'Install age; set AGE_RECIPIENT and BACKUP_TARGET.' >&2; exit 1; }
: "${AGE_RECIPIENT:?Set AGE_RECIPIENT}"
: "${BACKUP_TARGET:?Set an off-VPS BACKUP_TARGET (user@host:/directory)}"
RCLONE_IMAGE=rclone/rclone:1.71
compose=(bash scripts/compose.sh -f "${BACKUP_COMPOSE_FILE:-compose.production.yaml}")
run_id="backup-$(date -u +%Y%m%dT%H%M%SZ)"
started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
task_tmp=$(mktemp -d)
manifest_status=MISMATCH
record() {
  "${compose[@]}" exec -T db psql -U qllh -d qllh -v ON_ERROR_STOP=1 -q \
    -v id="$run_id" -v started="$started_at" -v status="$1" -v manifest_status="$manifest_status" -v location="${BACKUP_LOCATION_ALIAS:-offsite}" <<'SQL' >/dev/null || echo 'Could not record BackupRunSummary.' >&2
INSERT INTO "BackupRunSummary" ("id", "startedAt", "completedAt", "status", "manifestStatus", "checksumStatus", "locationAlias")
VALUES (:'id', :'started', now(), :'status', :'manifest_status', NULL, :'location')
ON CONFLICT ("id") DO UPDATE SET "completedAt" = now(), "status" = EXCLUDED."status", "manifestStatus" = EXCLUDED."manifestStatus";
SQL
}
finish() {
  local code=$?
  rm -rf "$task_tmp"
  if [[ $code -ne 0 ]]; then record FAILED; echo "Backup $run_id failed." >&2; fi
}
trap finish EXIT

mkdir -p "$task_tmp/objects"
"${compose[@]}" exec -T db pg_dump -U qllh -d qllh --format=custom > "$task_tmp/database.dump"
docker run --rm --env-file backend/.env \
  -e "DOCKER_S3_ENDPOINT=${BACKUP_S3_ENDPOINT:-${DOCKER_S3_ENDPOINT:-}}" \
  -v "$task_tmp/objects:/objects" --entrypoint sh "$RCLONE_IMAGE" -c '
  export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare \
    RCLONE_CONFIG_R2_ACCESS_KEY_ID="$S3_ACCESS_KEY" \
    RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$S3_SECRET_KEY" \
    RCLONE_CONFIG_R2_ENDPOINT="${DOCKER_S3_ENDPOINT:-$S3_ENDPOINT}" \
    RCLONE_CONFIG_R2_REGION="${S3_REGION:-auto}" \
    RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
  exec rclone copy "r2:$S3_BUCKET" /objects --fast-list --checksum'
# Đếm trên bản đã chép để manifest mô tả chính xác nội dung archive. MediaAsset
# READY/TRASHED/ORPHANED có object đã xác minh; bản tải dở không có byte chắc chắn.
db_manifest=$("${compose[@]}" exec -T db psql -U qllh -d qllh -v ON_ERROR_STOP=1 -At -F '|' <<'SQL'
SELECT count(*)::text, coalesce(sum("bytes"), 0)::text,
  coalesce((SELECT "migration_name" FROM "_prisma_migrations"
    WHERE "finished_at" IS NOT NULL ORDER BY "finished_at" DESC LIMIT 1), '')
FROM "MediaAsset"
WHERE "workspaceId" IS NOT NULL AND status IN ('READY', 'TRASHED', 'ORPHANED')
  AND "derivedObjectKey" IS NOT NULL;
SQL
)
IFS='|' read -r db_count db_bytes migration_version <<< "$db_manifest"
manifest_status=$(python3 - "$task_tmp/objects/ws" "$task_tmp/manifest.json" "$started_at" "$migration_version" "$db_count" "$db_bytes" <<'PY'
import json
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
files = (path for path in root.rglob('*') if path.is_file()) if root.exists() else ()
object_count = 0
object_bytes = 0
for path in files:
    object_count += 1
    object_bytes += path.stat().st_size
db_count, db_bytes = int(sys.argv[5]), int(sys.argv[6])
status = 'MATCH' if (object_count, object_bytes) == (db_count, db_bytes) else 'MISMATCH'
manifest = {
    'createdAt': sys.argv[3],
    'migrationVersion': sys.argv[4],
    'prefix': 'ws/',
    'objects': {'count': object_count, 'bytes': object_bytes},
    'mediaAsset': {'count': db_count, 'bytes': db_bytes},
    'status': status,
}
pathlib.Path(sys.argv[2]).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
print(status)
PY
)
archive="$task_tmp/qllh-${run_id#backup-}.tar.gz.age"
tar -C "$task_tmp" -czf - database.dump objects manifest.json | age -r "$AGE_RECIPIENT" -o "$archive"
rm -rf "$task_tmp/database.dump" "$task_tmp/objects"
scp -q "$archive" "$BACKUP_TARGET"
record SUCCEEDED
echo "Encrypted backup $(basename "$archive") sent to the off-VPS target."
