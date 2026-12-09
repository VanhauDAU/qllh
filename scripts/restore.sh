#!/usr/bin/env bash
# Khôi phục bản sao lưu của scripts/backup.sh vào một stack production TRỐNG:
# database chưa có bảng và bucket R2 (S3_BUCKET trong backend/.env) chưa có đối
# tượng. Không bao giờ ghi đè dữ liệu đang chạy. Web/worker chỉ mở sau khi đối
# chiếu bảng, queue, bucket và health (docs/06-deployment/README.md).
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RESTORE_ARCHIVE:?Set RESTORE_ARCHIVE to an explicit .age file}"
: "${AGE_IDENTITY:?Set AGE_IDENTITY to your age key path}"
if [[ "${RESTORE_TO_EMPTY:-}" != yes ]]; then echo 'Restore is restricted to a fresh empty recovery stack. Set RESTORE_TO_EMPTY=yes.' >&2; exit 1; fi
RCLONE_IMAGE=rclone/rclone:1.71
compose=(bash scripts/compose.sh -f compose.production.yaml)
task_restore=$(mktemp -d)
trap 'rm -rf "$task_restore"' EXIT
rclone_r2() {
  docker run --rm --env-file backend/.env -v "$task_restore:/backup:ro" --entrypoint sh "$RCLONE_IMAGE" -c '
    export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare \
      RCLONE_CONFIG_R2_ACCESS_KEY_ID="$S3_ACCESS_KEY" \
      RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$S3_SECRET_KEY" \
      RCLONE_CONFIG_R2_ENDPOINT="${DOCKER_S3_ENDPOINT:-$S3_ENDPOINT}" \
      RCLONE_CONFIG_R2_REGION="${S3_REGION:-auto}" \
      RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
    '"$1"
}
age -d -i "$AGE_IDENTITY" "$RESTORE_ARCHIVE" | tar -xz -C "$task_restore"
"${compose[@]}" up -d db
until "${compose[@]}" exec -T db pg_isready -U qllh -d qllh >/dev/null 2>&1; do sleep 2; done
if [[ "$("${compose[@]}" exec -T db psql -U qllh -d qllh -Atc "select count(*) from information_schema.tables where table_schema='public'")" != 0 ]]; then echo 'Database is not empty. Aborting.' >&2; exit 1; fi
# shellcheck disable=SC2016 # biến được mở rộng trong container rclone
if [[ -n "$(rclone_r2 'rclone lsf "r2:$S3_BUCKET" --max-depth 1 | head -n 1')" ]]; then echo 'Target R2 bucket is not empty. Aborting.' >&2; exit 1; fi
# shellcheck disable=SC2016
rclone_r2 'exec rclone copy /backup/objects "r2:$S3_BUCKET" --checksum'
"${compose[@]}" exec -T db pg_restore -U qllh -d qllh --exit-on-error < "$task_restore/database.dump"
echo "Restored into the empty stack. Verify tables, queues, bucket and health before starting web and worker."
