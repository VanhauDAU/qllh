#!/usr/bin/env bash
# Chạy TRÊN SERVER production, do workflow .github/workflows/deploy.yml gọi qua SSH.
# Kéo image đã build sẵn trên GitHub (ghcr.io), gắn tag qllh-*:latest để
# compose.production.yaml dùng như cũ, khởi động lại và tự quay về bản trước
# nếu web không healthy. Không build gì trên server.
#
# Có migration mới thì chụp database (pg_dump) vào backups/pre-migrate/ TRƯỚC
# khi đổi image; không chụp được thì dừng deploy, bản đang chạy giữ nguyên.
# Quay về bản trước chỉ đổi image, KHÔNG hoàn tác migration, nên migration phải
# tương thích ngược; migration đánh dấu `-- @rollback unsafe:` thì không tự quay
# về (docs/06-deployment/README.md mục "Migration và quay lại bản trước").
#
#   echo "$GHCR_TOKEN" | bash scripts/deploy-server.sh <commit-sha> <ghcr-user> <ghcr-prefix>
#
# Token GHCR (ngắn hạn, của lượt workflow) đọc từ stdin, không lưu lại.
set -euo pipefail
cd "$(dirname "$0")/.."

SHA="${1:?Thiếu commit SHA}"
GHCR_USER="${2:?Thiếu user GHCR}"
PREFIX="${3:?Thiếu tiền tố image, ví dụ ghcr.io/owner/qllh}"
SHORT="${SHA:0:7}"
SERVICES=(web worker migrate)
COMPOSE=(bash scripts/compose.sh -f compose.production.yaml)

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

read -r GHCR_TOKEN || true
if [ -n "${GHCR_TOKEN:-}" ]; then
  export DOCKER_CONFIG
  DOCKER_CONFIG="$(mktemp -d)"
  trap 'rm -rf "$DOCKER_CONFIG"' EXIT
  printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u "$GHCR_USER" --password-stdin >/dev/null
fi

log "Kéo image $SHORT"
pids=()
for s in "${SERVICES[@]}"; do
  docker pull -q "$PREFIX-$s:$SHA" >/dev/null &
  pids+=($!)
done
for p in "${pids[@]}"; do wait "$p"; done

MIGRATIONS=backend/database/prisma/migrations
SNAPSHOTS=backups/pre-migrate
SNAPSHOT=""

# Migration đã chạy xong trong database (rỗng nếu database mới tinh).
applied_migrations() {
  local ready
  ready="$("${COMPOSE[@]}" exec -T db psql -U qllh -d qllh -v ON_ERROR_STOP=1 -Atqc \
    "SELECT to_regclass('public._prisma_migrations') IS NOT NULL" </dev/null)" || return 1
  [ "$ready" = t ] || return 0
  "${COMPOSE[@]}" exec -T db psql -U qllh -d qllh -v ON_ERROR_STOP=1 -Atqc \
    'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL' </dev/null
}

log "Kiểm tra migration"
if [ -z "$("${COMPOSE[@]}" ps -q --status running db)" ]; then
  "${COMPOSE[@]}" up -d --wait db
fi
APPLIED="$(applied_migrations)"
PENDING=()
for dir in "$MIGRATIONS"/*/; do
  name="$(basename "$dir")"
  grep -qxF "$name" <<<"$APPLIED" || PENDING+=("$name")
done
if [ "${#PENDING[@]}" -gt 0 ] && [ -n "$APPLIED" ]; then
  log "Migration mới: ${PENDING[*]}"
  SNAPSHOT="$SNAPSHOTS/$(date -u +%Y%m%dT%H%M%SZ)-before-$SHORT.dump"
  (
    umask 077
    mkdir -p "$SNAPSHOTS"
    "${COMPOSE[@]}" exec -T db pg_dump -U qllh -d qllh --format=custom </dev/null >"$SNAPSHOT.partial"
    # Đọc lại mục lục để chắc bản chụp không cụt.
    "${COMPOSE[@]}" exec -T db pg_restore --list <"$SNAPSHOT.partial" >/dev/null
    mv "$SNAPSHOT.partial" "$SNAPSHOT"
  )
  log "Đã chụp database: $SNAPSHOT ($(du -h "$SNAPSHOT" | cut -f1))"
  # Tên bắt đầu bằng thời gian UTC: giữ 5 bản mới nhất.
  find "$SNAPSHOTS" -maxdepth 1 -name '*.partial' -delete
  find "$SNAPSHOTS" -maxdepth 1 -name '*.dump' | LC_ALL=C sort -r | tail -n +6 |
    while IFS= read -r old; do rm -f -- "$old"; done
fi

# Migration mới đã chạy mà bản trước không dùng được (in tên, mỗi dòng một).
# Không hỏi được database thì coi như đã chạy: thà không tự quay về.
unsafe_applied() {
  local now known=1 name
  now="$(applied_migrations)" || known=0
  for name in ${PENDING[@]+"${PENDING[@]}"}; do
    grep -qE '^-- @rollback unsafe:' "$MIGRATIONS/$name/migration.sql" || continue
    if [ "$known" = 0 ] || grep -qxF "$name" <<<"$now"; then echo "$name"; fi
  done
}

PREV="$(cut -d' ' -f1 .deployed-commit 2>/dev/null || true)"
if [ -n "$PREV" ] && [ "$PREV" != "$SHORT" ]; then
  for s in "${SERVICES[@]}"; do
    # Đã có tag bản trước thì giữ: sau một lượt lỗi không quay về được, `latest`
    # là bản lỗi chứ không phải bản $PREV.
    docker image inspect "qllh-$s:$PREV" >/dev/null 2>&1 && continue
    docker image inspect "qllh-$s:latest" >/dev/null 2>&1 && docker tag "qllh-$s:latest" "qllh-$s:$PREV"
  done
fi
for s in "${SERVICES[@]}"; do
  docker tag "$PREFIX-$s:$SHA" "qllh-$s:latest"
  docker rmi "$PREFIX-$s:$SHA" >/dev/null
done

wait_healthy() {
  local status="" id
  for _ in $(seq 1 60); do
    id="$("${COMPOSE[@]}" ps -q web)"
    status="$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || true)"
    [ "$status" = healthy ] && return 0
    sleep 2
  done
  log "web chưa healthy sau 120 giây (trạng thái: ${status:-không rõ})"
  return 1
}

log "Khởi động lại (migrate → worker → web)"
if "${COMPOSE[@]}" up -d --no-build && wait_healthy; then
  printf '%s %s\n' "$SHORT" "$(date -Iseconds)" > .deployed-commit
  log "Đã chạy bản $SHORT"
else
  "${COMPOSE[@]}" logs --tail=60 migrate worker web || true
  UNSAFE="$(unsafe_applied)"
  if [ -n "$UNSAFE" ]; then
    log "Lỗi: KHÔNG tự quay về bản ${PREV:-trước}. Bản đó không chạy được với migration đã áp dụng: ${UNSAFE//$'\n'/ }"
    log "Cách xử lý: sửa tiến (deploy bản vá), hoặc phục hồi bản chụp:"
    log "  CONFIRM_RESTORE=yes bash scripts/restore-snapshot.sh $SNAPSHOT ${PREV:-}"
  elif [ -n "$PREV" ] && docker image inspect "qllh-web:$PREV" >/dev/null 2>&1; then
    log "Lỗi: quay về bản $PREV (migration đã chạy không bị hoàn tác)"
    for s in "${SERVICES[@]}"; do docker tag "qllh-$s:$PREV" "qllh-$s:latest"; done
    # Không chạy lại migrate: nếu chính migration lỗi, Prisma từ chối mọi lượt
    # sau (P3009) và web/worker sẽ không bao giờ lên lại được.
    if "${COMPOSE[@]}" up -d --no-build --no-deps worker web && wait_healthy; then
      log "Đã quay về bản $PREV, web healthy"
    else
      log "Bản $PREV cũng không healthy: cần xử lý tay trên server"
    fi
    if [ -n "$SNAPSHOT" ]; then log "Bản chụp trước migration: $SNAPSHOT"; fi
  fi
  exit 1
fi

# Chỉ giữ bản đang chạy và một bản trước để quay lại; dọn lớp không còn dùng.
# Web đã chạy bản mới nên việc dọn (~1 phút) chạy ngầm, tách khỏi phiên SSH
# để workflow kết thúc ngay. Log ở ~/qllh-cleanup.log.
cleanup() {
  for s in "${SERVICES[@]}"; do
    docker images --format '{{.Tag}}' "qllh-$s" | grep -vxE "latest|$SHORT|${PREV:-latest}" |
      xargs -r -I{} docker rmi "qllh-$s:{}" >/dev/null || true
  done
  docker image prune -f >/dev/null
  log "Đã dọn image cũ"
}
(unset DOCKER_CONFIG; cleanup) </dev/null >>"$HOME/qllh-cleanup.log" 2>&1 &
disown
log "DEPLOY_DONE (đang dọn image cũ chạy ngầm)"
