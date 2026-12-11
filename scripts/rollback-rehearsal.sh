#!/usr/bin/env bash
# Diễn tập quay lại bản trước: chạy test tích hợp của MÃ NGUỒN CŨ trên database
# đã áp dụng migration MỚI — đúng tình huống khi deploy lỗi và server quay về
# image trước (migration không bị hoàn tác).
#
#   bash scripts/rollback-rehearsal.sh <nhánh/commit đang chạy, ví dụ origin/main>
#
# Cần DATABASE_URL trỏ tới database ĐÃ migrate bằng mã hiện tại, cùng kho tệp
# và Mailpit như `pnpm test:integration`. Không dùng với database thật.
set -euo pipefail
cd "$(dirname "$0")/.."
BASE="${1:?Thiếu bản trước, ví dụ origin/main}"
MIGRATIONS=backend/database/prisma/migrations
added=()
while IFS= read -r file; do
  [ -n "$file" ] && added+=("$file")
done < <(git diff --name-only --diff-filter=A "$BASE" -- "$MIGRATIONS/*/migration.sql"; git ls-files -o --exclude-standard -- "$MIGRATIONS/*/migration.sql")
if [ "${#added[@]}" -eq 0 ]; then
  echo "Không có migration mới so với $BASE: không cần diễn tập."
  exit 0
fi
if grep -lE '^-- @rollback unsafe:' "${added[@]}"; then
  echo "Migration trên đã khai báo không quay lại được: bỏ qua diễn tập, phải có bản chụp khi deploy."
  exit 0
fi
printf 'Migration mới: %s\n' "${added[@]}"
TREE="$(mktemp -d)/base"
trap 'git worktree remove --force "$TREE"' EXIT
git worktree add --detach "$TREE" "$BASE" >/dev/null
cp backend/.env "$TREE/backend/.env"
cp frontend/.env "$TREE/frontend/.env"
cd "$TREE"
pnpm install --frozen-lockfile --prefer-offline
pnpm db:generate
# foundation kiểm tra hình dạng schema/worker của đúng phiên bản nó đi kèm.
pnpm test:integration --exclude 'tests/integration/*foundation.test.ts'
