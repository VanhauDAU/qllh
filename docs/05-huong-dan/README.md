# Hướng dẫn phát triển

Quy trình nhánh, commit và PR: [Quy ước Git](quy-uoc-git.md).
Kho ảnh trên Cloudflare R2 và gửi thư thật qua Resend (hoặc Gmail để thử) khi chạy Docker: [R2 và gửi thư](r2-va-gmail.md).

1. Cài Docker, Node 24+ và pnpm 11.22.0.
2. Sao chép `frontend/.env.example` và `backend/.env.example` sang `.env` cùng thư mục.
3. `pnpm install --frozen-lockfile && pnpm db:generate`.
4. `bash scripts/compose.sh up --build -d` để chạy toàn bộ stack, gồm PostgreSQL, RustFS và Mailpit. ClamAV không chạy mặc định (ADR 0007, `VIRUS_SCANNER=none`); muốn thử thì thêm `--profile scanner` và đặt `VIRUS_SCANNER=clamav` trong `backend/.env`.
5. Hoặc bật db/storage/mailpit bằng Compose, chạy migration container rồi `pnpm dev` trên máy.

Web: localhost:3000; Mailpit: localhost:8025; RustFS: localhost:9000/9001; ClamAV (khi bật profile `scanner`): localhost:3310. Lệnh `bash scripts/compose.sh logs -f` xem log, `bash scripts/compose.sh down` dừng nhưng giữ volume.

Tạo Admin đầu tiên sau migration, bằng thông tin thật do chủ dự án nhập trực tiếp, không seed:

```sh
pnpm admin:bootstrap --name="..." --email="..." --phone="+84..." --confirm=BOOTSTRAP_ADMIN
```

Break-glass TOTP chỉ dùng sau khi xác minh trực tiếp chủ dự án:

```sh
pnpm admin:reset-totp --email="..." --reason="..." --confirm=RESET_ADMIN_TOTP
```

Kiểm tra: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm build`. Integration cần database/S3/SMTP local đã init; `pnpm test:integration`. E2E: `pnpm exec playwright install chromium`, sau đó `pnpm test:e2e`.

Không có seed hoặc tài khoản mẫu. Kiểm thử tự tạo fixture ngẫu nhiên và dọn fixture của chính nó; chưa có thao tác nghiệp vụ trên giao diện.
