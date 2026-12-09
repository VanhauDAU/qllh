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
compose=(bash scripts/compose.sh -f compose.production.yaml)
run_id="backup-$(date -u +%Y%m%dT%H%M%SZ)"
started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
task_tmp=$(mktemp -d)
record() {
  "${compose[@]}" exec -T db psql -U qllh -d qllh -v ON_ERROR_STOP=1 -q \
    -v id="$run_id" -v started="$started_at" -v status="$1" -v location="${BACKUP_LOCATION_ALIAS:-offsite}" <<'SQL' >/dev/null || echo 'Could not record BackupRunSummary.' >&2
INSERT INTO "BackupRunSummary" ("id", "startedAt", "completedAt", "status", "manifestStatus", "checksumStatus", "locationAlias")
VALUES (:'id', :'started', now(), :'status', NULL, NULL, :'location')
ON CONFLICT ("id") DO UPDATE SET "completedAt" = now(), "status" = EXCLUDED."status";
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
docker run --rm --env-file backend/.env -v "$task_tmp/objects:/objects" --entrypoint sh "$RCLONE_IMAGE" -c '
  export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare \
    RCLONE_CONFIG_R2_ACCESS_KEY_ID="$S3_ACCESS_KEY" \
    RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$S3_SECRET_KEY" \
    RCLONE_CONFIG_R2_ENDPOINT="${DOCKER_S3_ENDPOINT:-$S3_ENDPOINT}" \
    RCLONE_CONFIG_R2_REGION="${S3_REGION:-auto}" \
    RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
  exec rclone copy "r2:$S3_BUCKET" /objects --fast-list --checksum'
archive="$task_tmp/qllh-${run_id#backup-}.tar.gz.age"
tar -C "$task_tmp" -czf - database.dump objects | age -r "$AGE_RECIPIENT" -o "$archive"
rm -rf "$task_tmp/database.dump" "$task_tmp/objects"
scp -q "$archive" "$BACKUP_TARGET"
record SUCCEEDED
echo "Encrypted backup $(basename "$archive") sent to the off-VPS target."
