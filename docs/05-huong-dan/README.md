# Hướng dẫn phát triển

1. Cài Docker, Node 24+ và pnpm 11.22.0.
2. Sao chép `frontend/.env.example` và `backend/.env.example` sang `.env` cùng thư mục.
3. `pnpm install --frozen-lockfile && pnpm db:generate`.
4. `bash scripts/compose.sh up --build -d` để chạy toàn bộ stack.
5. Hoặc bật db/storage/mailpit bằng Compose, chạy migration container rồi `pnpm dev` trên máy.

Web: localhost:3000; Mailpit: localhost:8025; RustFS: localhost:9000/9001. Lệnh `bash scripts/compose.sh logs -f` xem log, `bash scripts/compose.sh down` dừng nhưng giữ volume.

Kiểm tra: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm build`. Integration cần database/S3/SMTP local đã init; `pnpm test:integration`. E2E: `pnpm exec playwright install chromium`, sau đó `pnpm test:e2e`.

Không có seed hoặc tài khoản mẫu. Kiểm thử tự tạo fixture ngẫu nhiên và dọn fixture của chính nó; chưa có thao tác nghiệp vụ trên giao diện.
