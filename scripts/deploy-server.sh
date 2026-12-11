#!/usr/bin/env bash
# Chạy TRÊN SERVER production, do workflow .github/workflows/deploy.yml gọi qua SSH.
# Kéo image đã build sẵn trên GitHub (ghcr.io), gắn tag qllh-*:latest để
# compose.production.yaml dùng như cũ, khởi động lại và tự quay về bản trước
# nếu web không healthy. Không build gì trên server.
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

PREV="$(cut -d' ' -f1 .deployed-commit 2>/dev/null || true)"
if [ -n "$PREV" ] && [ "$PREV" != "$SHORT" ]; then
  for s in "${SERVICES[@]}"; do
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
  if [ -n "$PREV" ] && docker image inspect "qllh-web:$PREV" >/dev/null 2>&1; then
    log "Lỗi: quay về bản $PREV (migration đã chạy không bị hoàn tác)"
    for s in "${SERVICES[@]}"; do docker tag "qllh-$s:$PREV" "qllh-$s:latest"; done
    "${COMPOSE[@]}" up -d --no-build || true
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
