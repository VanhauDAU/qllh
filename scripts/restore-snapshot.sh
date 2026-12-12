#!/usr/bin/env bash
# Phục hồi database từ bản chụp trước migration (deploy-server.sh tạo trong
# backups/pre-migrate/), dùng khi migration không tương thích ngược bị lỗi.
#
#   CONFIRM_RESTORE=yes bash scripts/restore-snapshot.sh <tệp .dump> [commit trước]
#
# MỌI dữ liệu ghi sau lúc chụp sẽ không còn trong database đang dùng. Database
# hiện tại không bị xóa mà đổi tên thành qllh_before_restore_<giờ UTC>, để đối
# chiếu rồi tự xóa sau. Có [commit trước] thì gắn lại image bản đó và chạy.
set -euo pipefail
cd "$(dirname "$0")/.."
FILE="${1:?Thiếu tệp bản chụp, xem backups/pre-migrate/}"
PREV="${2:-}"
COMPOSE=(bash scripts/compose.sh -f compose.production.yaml)
[ -s "$FILE" ] || { echo "Không đọc được $FILE" >&2; exit 1; }
if [ "${CONFIRM_RESTORE:-}" != yes ]; then
  echo "Dữ liệu ghi sau lúc chụp sẽ không còn. Đặt CONFIRM_RESTORE=yes để tiếp tục." >&2
  exit 1
fi
if [ -n "$PREV" ]; then
  for s in web worker migrate; do docker image inspect "qllh-$s:$PREV" >/dev/null; done
fi
STAMP="$(date -u +%Y%m%dt%H%M%S)"
NEW="qllh_restore_$STAMP"
OLD="qllh_before_restore_$STAMP"
sql() { "${COMPOSE[@]}" exec -T db psql -U qllh -d postgres -v ON_ERROR_STOP=1 -qc "$1" </dev/null; }

"${COMPOSE[@]}" exec -T db pg_restore --list <"$FILE" >/dev/null
# Nạp vào database mới trước: tệp hỏng thì dừng ở đây, chưa đụng database cũ.
sql "CREATE DATABASE $NEW OWNER qllh"
sql "GRANT CONNECT ON DATABASE $NEW TO qllh_app"
if ! "${COMPOSE[@]}" exec -T db pg_restore -U qllh -d "$NEW" --exit-on-error <"$FILE"; then
  sql "DROP DATABASE $NEW"
  echo "Phục hồi lỗi. Database đang dùng chưa bị thay đổi." >&2
  exit 1
fi
"${COMPOSE[@]}" stop web worker migrate
sql "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'qllh'" >/dev/null
sql "ALTER DATABASE qllh RENAME TO $OLD"
sql "ALTER DATABASE $NEW RENAME TO qllh"
rm -f backups/pre-migrate/.unsafe-cutover
echo "Đã phục hồi. Database cũ: $OLD (xóa khi không cần: DROP DATABASE $OLD)."
if [ -n "$PREV" ]; then
  for s in web worker migrate; do docker tag "qllh-$s:$PREV" "qllh-$s:latest"; done
  "${COMPOSE[@]}" up -d --no-build --no-deps worker web
  printf '%s %s\n' "$PREV" "$(date -Iseconds)" >.deployed-commit
  echo "Đang chạy lại bản $PREV. Kiểm tra https://<domain>/health/ready."
else
  echo "Web và worker đang dừng: gắn image phù hợp với database này rồi khởi động."
fi
