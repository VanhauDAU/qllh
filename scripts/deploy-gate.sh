#!/usr/bin/env bash
# Cổng SSH cho khóa deploy của GitHub Actions. Trong ~/.ssh/authorized_keys
# của server, khóa đó được gắn:
#   restrict,command="bash /srv/qllh/scripts/deploy-gate.sh" ssh-ed25519 ...
# nên chỉ làm được hai việc dưới đây, không mở được shell.
set -euo pipefail
APP=/srv/qllh
read -r -a ARGS <<< "${SSH_ORIGINAL_COMMAND:-}"

case "${ARGS[0]:-}" in
  sync)
    # stdin: `git archive` của commit cần deploy. Giữ env, dấu bản đang chạy
    # và các bản sao lưu env trên server.
    SRC="$HOME/qllh-src.new"
    rm -rf "$SRC" && mkdir -p "$SRC"
    tar -x -C "$SRC"
    rsync -a --delete \
      --exclude='/backend/.env*' --exclude='/frontend/.env*' \
      --exclude=/.deployed-commit --exclude=/backups \
      "$SRC/" "$APP/"
    rm -rf "$SRC"
    echo "SYNC_DONE"
    ;;
  deploy)
    [[ "${ARGS[1]:-}" =~ ^[0-9a-f]{40}$ ]] || { echo "SHA không hợp lệ" >&2; exit 2; }
    [[ "${ARGS[2]:-}" =~ ^[A-Za-z0-9-]+$ ]] || { echo "User không hợp lệ" >&2; exit 2; }
    [[ "${ARGS[3]:-}" =~ ^ghcr\.io/[a-z0-9._/-]+$ ]] || { echo "Tiền tố image không hợp lệ" >&2; exit 2; }
    exec bash "$APP/scripts/deploy-server.sh" "${ARGS[1]}" "${ARGS[2]}" "${ARGS[3]}"
    ;;
  *)
    echo "Lệnh không được phép" >&2
    exit 1
    ;;
esac
