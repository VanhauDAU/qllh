# Docker và triển khai

## Env

Chỉ có `frontend/.env` (public configuration) và `backend/.env` (database, auth, SMTP, S3 và Compose). Hai `.env.example` được commit. Compose lấy nội suy bằng hai `--env-file`; wrapper `scripts/compose.sh` đã thêm sẵn. Không tạo root `.env`.

Next local đọc backend env trong `next.config.ts` trên server; worker tự đọc `backend/.env`. Container nhận biến tại runtime qua env_file. Không COPY env vào image. Dùng secret ngẫu nhiên URL-safe; thay mật khẩu DB cần đổi role trong DB cùng lúc, không chỉ sửa env trên volume cũ.

## Production giai đoạn đầu

Quyết định: [ADR 0005](../adr/0005-production-deploy-r2-no-scanner.md). Một VPS chạy `db`, `migrate`, `worker`, `web`, `caddy` bằng `compose.production.yaml`; tệp lưu trên **Cloudflare R2** (không chạy RustFS), **không có ClamAV** (`VIRUS_SCANNER=none` đặt sẵn trong compose), không Mailpit, không publish DB. Caddy cấp HTTPS. Bộ này cần khoảng 1,5–2 GB RAM; build image Next.js cần thêm RAM, nên build trên máy ≥ 4 GB hoặc build ở nơi khác.

Gợi ý hạ tầng miễn phí: Oracle Cloud Always Free, máy Ampere A1 (ARM, đến 4 OCPU/24 GB), Ubuntu 24.04, region gần Việt Nam (Singapore/Tokyo). Mọi image đang dùng đều có bản arm64. Lưu ý: home region không đổi được; nâng tài khoản lên Pay As You Go (vẫn miễn phí trong hạn mức, đặt cảnh báo ngân sách) để máy rỗi không bị thu hồi; mở 80/443 ở cả Security List của VCN lẫn iptables trong máy.

### 1. Tên miền và R2

1. Thêm domain vào Cloudflare, đổi nameserver tại nhà đăng ký sang Cloudflare.
2. Tạo bucket R2 **production riêng** (ví dụ `qllh-prod`), Standard, private (không bật `r2.dev`/custom domain). CORS: như [hướng dẫn R2](../05-huong-dan/r2-va-gmail.md) mục 3 nhưng `AllowedOrigins` chỉ là `https://<domain>`.
3. Tạo API token **Object Read & Write** giới hạn vào bucket đó. Không dùng chung token/bucket với dev.

### 2. Chuẩn bị VPS

Cài Docker Engine + Compose plugin, `age`, `git`. Chỉ đăng nhập SSH bằng key, tắt đăng nhập mật khẩu và root. Mở 22/80/443. Clone repo (nhánh phát hành `main`), tạo `backend/.env` và `frontend/.env` từ hai tệp `.env.example` ngay trên VPS (`chmod 600`):

| Biến                                      | Giá trị production                                                                                              |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `APP_DOMAIN`                              | Domain, ví dụ `eduvh.click`                                                                                     |
| `BETTER_AUTH_URL`                         | `https://<domain>`                                                                                              |
| `DB_PASSWORD`, `APP_DB_PASSWORD`          | `openssl rand -hex 24` (mỗi biến một giá trị); `DATABASE_URL` dùng cùng `APP_DB_PASSWORD`                       |
| `BETTER_AUTH_SECRET`                      | `openssl rand -hex 32`                                                                                          |
| `DATA_ENCRYPTION_KEY`                     | `openssl rand -base64 32`. **Mất khóa này là mất dữ liệu đã mã hóa**: lưu một bản ngoài VPS                     |
| `DOCKER_S3_ENDPOINT`, `S3_ENDPOINT`       | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`                                                                 |
| `S3_REGION`, `S3_BUCKET`                  | `auto`, tên bucket production                                                                                   |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY`          | Khóa API token R2 production                                                                                    |
| `STORAGE_CORS_ORIGINS`                    | `https://<domain>`                                                                                              |
| `SMTP_*`, `DOCKER_SMTP_HOST`, `SMTP_FROM` | SMTP thật: Resend theo [hướng dẫn](../05-huong-dan/r2-va-gmail.md) mục 4–5; `EMAIL_POLICY=essential` (ADR 0010) |
| `NEXT_PUBLIC_APP_URL` (frontend)          | `https://<domain>`                                                                                              |

Google OAuth (nếu dùng): thêm `https://<domain>/api/auth/callback/google` vào redirect URI.

Tích hợp Google Meet (ADR 0008, nếu bật): OAuth client **riêng**, redirect URI `https://<domain>/api/integrations/google/callback`; điền `GOOGLE_INTEGRATION_CLIENT_ID`, `GOOGLE_INTEGRATION_CLIENT_SECRET`, `GOOGLE_INTEGRATION_REDIRECT_URI` trong `backend/.env`, bật Meet REST API trong Google Cloud, rồi bật cờ ở Admin → Cấu hình. Thiếu biến thì nút tạo link tự ẩn.

### 3. Chạy

Trỏ bản ghi A của domain về IP VPS, để **DNS only** cho tới khi Caddy cấp xong chứng chỉ.

```sh
bash scripts/compose.sh -f compose.production.yaml config --quiet
bash scripts/compose.sh -f compose.production.yaml up --build -d
bash scripts/compose.sh -f compose.production.yaml run --rm migrate pnpm admin:bootstrap --name="..." --email="..." --phone="..." --confirm=BOOTSTRAP_ADMIN
```

`config --quiet` báo ngay biến bắt buộc còn thiếu. `migrate` chạy migration và `infra:init` (queue, kiểm tra bucket, CORS); worker và web chỉ chạy sau khi nó thành công. Không seed dữ liệu; tài khoản Admin đầu tiên tạo bằng `admin:bootstrap` (thư kích hoạt gửi tới email đã nhập, nên SMTP phải chạy được).

Kiểm tra: `https://<domain>/health/ready` trả `ready`; Admin → Sức khỏe hệ thống (máy quét hiện “Không triển khai”); tải ảnh đại diện và thấy tệp trong bucket; gửi một thư thật. Xong thì bật proxy Cloudflare (mây cam) với SSL **Full (strict)**.

Cập nhật phiên bản: `git pull` rồi chạy lại lệnh `up --build -d`.

## Backup và phục hồi

`pnpm backup` (`scripts/backup.sh`): `pg_dump` PostgreSQL, chép toàn bộ bucket R2 bằng image `rclone/rclone`, nén, mã hóa bằng `age`, `scp` ra máy ngoài VPS và ghi `BackupRunSummary` (Admin thấy lần sao lưu gần nhất). Không cần dừng web/worker. Đặt `AGE_RECIPIENT`, `BACKUP_TARGET=user@host:/thu-muc`, tùy chọn `BACKUP_LOCATION_ALIAS`. Lập lịch hằng ngày bằng cron của VPS, ví dụ 02:30 giờ Việt Nam (cron chạy theo UTC):

```cron
30 19 * * * cd /srv/qllh && AGE_RECIPIENT=age1... BACKUP_TARGET=backup@host:/srv/qllh-backups bash scripts/backup.sh >> /var/log/qllh-backup.log 2>&1
```

`pnpm restore` (`scripts/restore.sh`) yêu cầu `RESTORE_ARCHIVE`, `AGE_IDENTITY`, `RESTORE_TO_EMPTY=yes`, và chỉ chạy khi database chưa có bảng **và** bucket R2 trong `backend/.env` chưa có đối tượng (khôi phục vào bucket mới, token có quyền ghi). Khôi phục dump không chạy init lại đè schema. Đối chiếu bảng, queue, bucket và health trước khi mở web/worker. Giữ khóa age ngoài VPS; thử khôi phục trước khi nhận dữ liệu thật và mỗi tháng.

## Bật lại quét virus

Thêm dịch vụ `scanner` (như `compose.yaml`) vào `compose.production.yaml`, bỏ `VIRUS_SCANNER: none`, đặt `CLAMAV_HOST: scanner`, thêm volume `virusdb`. Bắt buộc trước khi mở upload tài liệu/bài tập/bài nộp ([ADR 0005](../adr/0005-production-deploy-r2-no-scanner.md)).
