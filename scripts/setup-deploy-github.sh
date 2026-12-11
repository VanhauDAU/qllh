#!/usr/bin/env bash
# Chủ dự án chạy MỘT LẦN trên máy mình để nối GitHub Actions với server:
#   1. tạo khóa SSH riêng cho deploy (không dùng lại khóa cá nhân),
#   2. thêm khóa đó vào server, bị giới hạn chỉ chạy scripts/deploy-gate.sh,
#   3. lưu khóa + host vào GitHub Secrets của repo bằng `gh`.
# Cần: `gh auth login` rồi, và SSH được vào server bằng khóa hiện có.
#
#   DEPLOY_HOST=1.2.3.4 ADMIN_KEY=~/.ssh/khoa_hien_co bash scripts/setup-deploy-github.sh
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${DEPLOY_HOST:?Đặt DEPLOY_HOST=<IP server>}"
USER_NAME="${DEPLOY_USER:-deploy}"
ADMIN_KEY="${ADMIN_KEY:?Đặt ADMIN_KEY=<khóa SSH đang dùng để vào server>}"
KEY="${DEPLOY_KEY_FILE:-$HOME/.ssh/qllh_github_deploy}"
ADMIN_SSH=(ssh -i "$ADMIN_KEY" -o IdentitiesOnly=yes "$USER_NAME@$HOST")

command -v gh >/dev/null || { echo "Cần cài GitHub CLI (gh)."; exit 1; }
gh auth status >/dev/null

if [ ! -f "$KEY" ]; then
  ssh-keygen -t ed25519 -N "" -C "github-actions-qllh-deploy" -f "$KEY" >/dev/null
  echo "Đã tạo khóa $KEY"
fi
PUB="$(cat "$KEY.pub")"

# Thêm (hoặc thay) dòng khóa deploy trong authorized_keys, giới hạn bằng cổng.
LINE="restrict,command=\"bash /srv/qllh/scripts/deploy-gate.sh\" $PUB"
printf '%s\n' "$LINE" | "${ADMIN_SSH[@]}" '
  set -e
  install -m 700 -d ~/.ssh
  touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys
  read -r LINE
  grep -v "github-actions-qllh-deploy" ~/.ssh/authorized_keys > ~/.ssh/authorized_keys.tmp || true
  printf "%s\n" "$LINE" >> ~/.ssh/authorized_keys.tmp
  mv ~/.ssh/authorized_keys.tmp ~/.ssh/authorized_keys
'
echo "Đã thêm khóa deploy (bị giới hạn) vào server"

# Lần đồng bộ đầu tiên cũng đi qua cổng nên server phải có sẵn hai script này.
for f in deploy-gate.sh deploy-server.sh; do
  "${ADMIN_SSH[@]}" "cat > /srv/qllh/scripts/$f" < "scripts/$f"
done

# Dấu vân tay server lấy từ known_hosts của máy này (đã tin khi SSH vào);
# chưa có thì mới quét.
KNOWN="$(ssh-keygen -F "$HOST" 2>/dev/null | grep -v '^#' || true)"
[ -n "$KNOWN" ] || KNOWN="$(ssh-keyscan -t ed25519,rsa,ecdsa "$HOST" 2>/dev/null)"
printf '%s\n' "$KNOWN" | gh secret set DEPLOY_KNOWN_HOSTS
gh secret set DEPLOY_SSH_KEY < "$KEY"
printf '%s' "$HOST" | gh secret set DEPLOY_HOST
printf '%s' "$USER_NAME" | gh secret set DEPLOY_USER
echo "Đã lưu DEPLOY_SSH_KEY, DEPLOY_KNOWN_HOSTS, DEPLOY_HOST, DEPLOY_USER vào GitHub Secrets."
