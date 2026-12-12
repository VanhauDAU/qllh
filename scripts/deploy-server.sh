#!/usr/bin/env bash
# Chạy trên server qua deploy-gate.sh. Token GHCR ngắn hạn đọc từ stdin.
set -euo pipefail
cd "$(dirname "$0")/.."

SHA="${1:?Thiếu commit SHA}"
GHCR_USER="${2:?Thiếu user GHCR}"
PREFIX="${3:?Thiếu tiền tố image, ví dụ ghcr.io/owner/qllh}"
SHORT="${SHA:0:7}"
SERVICES=(web worker migrate)
COMPOSE=(bash scripts/compose.sh -f compose.production.yaml)
MIGRATIONS=backend/database/prisma/migrations
SNAPSHOTS=backups/pre-migrate
# Qua được cả lần deploy bị ngắt giữa chừng. sync giữ dấu và bản chụp trong backups/.
UNSAFE_STATE="$SNAPSHOTS/.unsafe-cutover"
SNAPSHOT=""
RECOVERY=""
RECOVERY_PREV=""
PREV="$(cut -d' ' -f1 .deployed-commit 2>/dev/null || true)"

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

db_sql() {
  "${COMPOSE[@]}" exec -T db psql -U qllh -d qllh -v ON_ERROR_STOP=1 -Atqc "$1" </dev/null
}

migration_state() {
  local ready
  ready="$(db_sql "SELECT to_regclass('public._prisma_migrations') IS NOT NULL")" || return 1
  case "$ready" in
    f) return 0 ;;
    t) db_sql "SELECT CASE WHEN finished_at IS NULL THEN 'started|' ELSE 'finished|' END || migration_name
                 FROM public.\"_prisma_migrations\" WHERE rolled_back_at IS NULL" ;;
    *) return 1 ;;
  esac
}

stop_writers() {
  local ids states
  "${COMPOSE[@]}" stop web worker || return 1
  ids="$("${COMPOSE[@]}" ps -aq web worker)" || return 1
  [ -n "$ids" ] || return 0
  # Một ID mỗi dòng. Chỉ chấp nhận các trạng thái không thể còn writer.
  local containers=()
  while IFS= read -r id; do containers+=("$id"); done <<<"$ids"
  states="$(docker inspect -f '{{.State.Status}}' "${containers[@]}")" || return 1
  [ -n "$states" ] && ! grep -qvE '^(created|exited|dead)$' <<<"$states"
}

hold_maintenance() {
  log "$1"
  if ! stop_writers; then
    log "Không xác nhận được web và worker đã dừng. Kiểm tra và dừng cả hai trên server."
  fi
  log "Giữ chế độ bảo trì. Kiểm tra _prisma_migrations và đối chiếu schema trước khi sửa tiến."
  if [ -n "$RECOVERY" ]; then
    local command
    printf -v command 'CONFIRM_RESTORE=yes bash scripts/restore-snapshot.sh %q' "$RECOVERY"
    if [ -n "$RECOVERY_PREV" ]; then printf -v command '%s %q' "$command" "$RECOVERY_PREV"; fi
    log "Phục hồi bản chụp sau khi chủ dự án duyệt:"
    log "  $command"
  else
    log "Chưa xác định được bản chụp: kiểm tra $SNAPSHOTS và bản sao lưu ngoài VPS."
  fi
  exit 1
}

take_snapshot() (
  umask 077
  mkdir -p "$SNAPSHOTS" &&
    "${COMPOSE[@]}" exec -T db pg_dump -U qllh -d qllh --format=custom </dev/null >"$SNAPSHOT.partial" &&
    "${COMPOSE[@]}" exec -T db pg_restore --list <"$SNAPSHOT.partial" >/dev/null &&
    mv "$SNAPSHOT.partial" "$SNAPSHOT"
)

wait_healthy() {
  local web worker states=""
  for _ in $(seq 1 60); do
    web="$("${COMPOSE[@]}" ps -q web)" || return 1
    worker="$("${COMPOSE[@]}" ps -q worker)" || return 1
    if [ -n "$web" ] && [ -n "$worker" ]; then
      states="$(docker inspect -f '{{.State.Status}} {{.State.Health.Status}}' "$web" "$worker" 2>/dev/null)" || states=""
      [ "$states" != $'running healthy\nrunning healthy' ] || return 0
    fi
    sleep 2
  done
  log "Web/worker chưa cùng healthy sau 120 giây: ${states//$'\n'/, }"
  return 1
}

if [ -f "$UNSAFE_STATE" ]; then
  { IFS= read -r RECOVERY; IFS= read -r RECOVERY_PREV; } <"$UNSAFE_STATE"
fi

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
  pids+=("$!")
done
for p in "${pids[@]}"; do wait "$p"; done

log "Kiểm tra migration"
if ! db_running="$("${COMPOSE[@]}" ps -q --status running db)" ||
  { [ -z "$db_running" ] && ! "${COMPOSE[@]}" up -d --wait db; }; then
  hold_maintenance "Không xác nhận được database đang chạy."
fi
STATE="$(migration_state)" || hold_maintenance "Không đọc được _prisma_migrations."
APPLIED="$(sed -n 's/^finished|//p' <<<"$STATE")"
PENDING=()
UNSAFE=()
for dir in "$MIGRATIONS"/*/; do
  name="$(basename "$dir")"
  if grep -q '^-- @rollback unsafe:' "$dir/migration.sql"; then
    if grep -qxF "started|$name" <<<"$STATE"; then
      hold_maintenance "Migration unsafe $name đã bắt đầu và chưa hoàn tất."
    fi
    grep -qxF "$name" <<<"$APPLIED" || UNSAFE+=("$name")
  fi
  grep -qxF "$name" <<<"$APPLIED" || PENDING+=("$name")
done

if [ -n "$PREV" ]; then
  for s in "${SERVICES[@]}"; do
    # latest có thể là bản đang sửa tiến. Không ghi đè tag bản đã chạy ổn.
    docker image inspect "qllh-$s:$PREV" >/dev/null 2>&1 ||
      docker tag "qllh-$s:latest" "qllh-$s:$PREV"
  done
fi

PRIOR_UNSAFE="$RECOVERY"
RUNNING_WRITERS=()
if [ "${#UNSAFE[@]}" -gt 0 ] || [ -n "$PRIOR_UNSAFE" ]; then
  running="$("${COMPOSE[@]}" ps --status running --services web worker)" ||
    hold_maintenance "Không kiểm tra được web và worker."
  while IFS= read -r service; do
    [ -z "$service" ] || RUNNING_WRITERS+=("$service")
  done <<<"$running"
  log "Dừng web và worker trước khi chụp database."
  stop_writers || hold_maintenance "Không xác nhận được web và worker đã dừng."
fi

if [ "${#PENDING[@]}" -gt 0 ] && { [ -n "$APPLIED" ] || [ "${#UNSAFE[@]}" -gt 0 ]; }; then
  log "Migration mới: ${PENDING[*]}"
  SNAPSHOT="$SNAPSHOTS/$(date -u +%Y%m%dT%H%M%SZ)-before-$SHORT.dump"
  if ! take_snapshot; then
    rm -f "$SNAPSHOT.partial"
    log "Chụp database lỗi trước khi migrate."
    if [ -z "$PRIOR_UNSAFE" ] && [ "${#RUNNING_WRITERS[@]}" -gt 0 ]; then
      "${COMPOSE[@]}" start "${RUNNING_WRITERS[@]}" ||
        log "Không bật lại được các tiến trình cũ. Kiểm tra trạng thái trên server."
    fi
    exit 1
  fi
  log "Đã chụp database: $SNAPSHOT"
fi

if [ "${#UNSAFE[@]}" -gt 0 ] && [ -z "$PRIOR_UNSAFE" ]; then
  # Ghi trước khi chạy Prisma, kể cả khi phiên deploy có thể bị ngắt.
  if ! (umask 077; printf '%s\n' "$SNAPSHOT" "$PREV" >"$UNSAFE_STATE.partial" &&
    mv "$UNSAFE_STATE.partial" "$UNSAFE_STATE"); then
    hold_maintenance "Không lưu được dấu phục hồi. Chưa chạy migrate."
  fi
  RECOVERY="$SNAPSHOT"
  RECOVERY_PREV="$PREV"
fi

set_image_tags() {
  local prefix="$1" tag="$2" service
  for service in "${SERVICES[@]}"; do
    docker tag "$prefix-$service:$tag" "qllh-$service:latest" || return 1
  done
}

log "Khởi động lại (migrate → worker → web)"
if set_image_tags "$PREFIX" "$SHA" && "${COMPOSE[@]}" up -d --no-build && wait_healthy; then
  printf '%s %s\n' "$SHORT" "$(date -Iseconds)" > .deployed-commit
  rm -f "$UNSAFE_STATE"
  log "Đã chạy bản $SHORT, web và worker healthy"
else
  "${COMPOSE[@]}" logs --tail=60 migrate worker web || true
  if [ -n "$PRIOR_UNSAFE" ]; then
    hold_maintenance "Lỗi khi sửa tiến sau migration unsafe."
  fi
  STATE="$(migration_state)" || hold_maintenance "Không xác định được trạng thái migration sau lỗi."
  for name in ${UNSAFE[@]+"${UNSAFE[@]}"}; do
    if grep -qxF -e "started|$name" -e "finished|$name" <<<"$STATE"; then
      hold_maintenance "Migration unsafe $name có thể đã thay đổi database."
    fi
  done
  rm -f "$UNSAFE_STATE"
  if [ -n "$PREV" ]; then
    log "Quay về bản $PREV. Giữ schema hiện tại."
    if set_image_tags qllh "$PREV" &&
      "${COMPOSE[@]}" up -d --no-build --no-deps worker web && wait_healthy; then
      log "Đã quay về bản $PREV, web và worker healthy"
    else
      log "Bản $PREV chưa healthy. Kiểm tra trên server."
    fi
  fi
  if [ -n "$SNAPSHOT" ]; then log "Bản chụp trước migration: $SNAPSHOT"; fi
  exit 1
fi

# Dọn trong lượt deploy đã khóa để không đụng tag/bản chụp của lượt sau.
if [ -n "$SNAPSHOT" ]; then
  find "$SNAPSHOTS" -maxdepth 1 -name '*.dump' | LC_ALL=C sort -r | tail -n +6 |
    while IFS= read -r old; do rm -f -- "$old"; done
fi
for s in "${SERVICES[@]}"; do
  docker rmi "$PREFIX-$s:$SHA" >/dev/null || true
  docker images --format '{{.Tag}}' "qllh-$s" | grep -vxE "latest|$SHORT|${PREV:-latest}" |
    xargs -r -I{} docker rmi "qllh-$s:{}" >/dev/null || true
done
docker image prune -f >/dev/null || true
log "DEPLOY_DONE"
