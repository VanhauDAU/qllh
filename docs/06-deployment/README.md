# Docker và triển khai

## Env

Chỉ có `frontend/.env` (public configuration) và `backend/.env` (database, auth, SMTP, S3 và Compose). Hai `.env.example` được commit. Compose lấy nội suy bằng hai `--env-file`; wrapper `scripts/compose.sh` đã thêm sẵn. Không tạo root `.env`.

Next local đọc backend env trong `next.config.ts` trên server; worker tự đọc `backend/.env`. Container nhận biến tại runtime qua env_file. Không COPY env vào image. Dùng secret ngẫu nhiên URL-safe; thay mật khẩu DB cần đổi role trong DB cùng lúc, không chỉ sửa env trên volume cũ.

## Production giai đoạn đầu

Quyết định: [ADR 0005](../adr/0005-production-deploy-r2-no-scanner.md). Một VPS chạy `db`, `migrate`, `worker`, `web`, `caddy` bằng `compose.production.yaml`; tệp lưu trên **Cloudflare R2** (không chạy RustFS), **không có ClamAV** (`VIRUS_SCANNER=none` đặt sẵn trong compose), không Mailpit, không publish DB. Caddy cấp HTTPS. Bộ này cần khoảng 1,5–2 GB RAM; build image Next.js cần thêm RAM, nên build trên máy ≥ 4 GB hoặc build ở nơi khác.

Gợi ý hạ tầng miễn phí: Oracle Cloud Always Free, máy Ampere A1 (ARM, đến 4 OCPU/24 GB), Ubuntu 24.04, region gần Việt Nam (Singapore/Tokyo). Các image nền đều có bản arm64, nhưng `deploy.yml` hiện chỉ build image x64: dùng máy ARM thì phải thêm `platforms` vào workflow trước. Lưu ý: home region không đổi được; nâng tài khoản lên Pay As You Go (vẫn miễn phí trong hạn mức, đặt cảnh báo ngân sách) để máy rỗi không bị thu hồi; mở 80/443 ở cả Security List của VCN lẫn iptables trong máy.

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

### Ba tên miền con cho các cổng

Bật bằng `PORTAL_SUBDOMAINS=true` trong `backend/.env` trên VPS. Đặt `APP_DOMAIN=eduvh.site` và `BETTER_AUTH_URL=https://eduvh.site` nếu dùng tên miền ví dụ này. Nếu tiếp tục dùng tên miền hiện tại thì điền tên miền hiện tại cho cả hai biến. Ứng dụng lấy tên miền gốc từ `BETTER_AUTH_URL`, còn Caddy lấy từ `APP_DOMAIN` để định tuyến HTTPS vào cùng dịch vụ `web`. Khi đổi tên miền gốc, cập nhật `NEXT_PUBLIC_APP_URL` trong `frontend/.env` và biến repository `PRODUCTION_APP_URL` trong GitHub Actions để health check dùng đúng URL.

1. Tại nơi quản lý DNS của tên miền, thêm ba bản ghi `A` cho `giaovien`, `admin`, `hocvien` trỏ tới cùng địa chỉ IP của VPS. Giữ bản ghi của tên miền gốc để phục vụ đăng nhập, các trang công khai và link cũ. Nếu dùng proxy Cloudflare, để các bản ghi mới ở **DNS only** khi Caddy cấp chứng chỉ. Sau khi cả ba tên miền con mở được qua HTTPS, có thể bật proxy và chọn **Full (strict)**.
2. Đăng nhập Google tiếp tục dùng `https://eduvh.site/api/auth/callback/google`. Nếu đổi tên miền gốc, thêm URI mới vào OAuth client đăng nhập. Google Meet tiếp tục dùng `https://eduvh.site/api/integrations/google/callback` trên OAuth client riêng của Meet. Khi bật subdomain, ứng dụng chuyển callback này nội bộ về cổng giáo viên. Chỉ cập nhật `GOOGLE_INTEGRATION_REDIRECT_URI` và URI đã khai báo trên Google Cloud nếu đổi tên miền gốc.
3. Khi deploy, `infra:init` và worker cập nhật CORS của bucket R2 với tên miền gốc và ba tên miền con. Nếu CORS do quản trị viên cấu hình tay, thêm bốn origin HTTPS này vào `AllowedOrigins`. Giữ bucket private.
4. Sau deploy, kiểm tra URL gốc của ba cổng và một đường dẫn cũ có query. Ví dụ `https://eduvh.site/giaovien/lich-day?tab=tuan` chuyển tới `https://giaovien.eduvh.site/lich-day?tab=tuan`. Xác minh đăng nhập đúng vai trò, Admin TOTP, một lượt tải tệp lên, và Google Meet nếu đã bật.

Việc bật chế độ này tạo cookie phiên mới, nên người dùng đăng nhập lại một lần. Cookie phiên dùng chung trong phạm vi tên miền gốc. Chỉ bật với tên miền dành cho QLLH, có toàn bộ tên miền con do cùng đơn vị kiểm soát. Để `PORTAL_SUBDOMAINS=false` khi vẫn muốn dùng các đường dẫn `/giaovien`, `/admin`, `/hocvien` trên tên miền gốc.

### 3. Chạy

Trỏ bản ghi A của domain về IP VPS, để **DNS only** cho tới khi Caddy cấp xong chứng chỉ.

```sh
bash scripts/compose.sh -f compose.production.yaml config --quiet
bash scripts/compose.sh -f compose.production.yaml up --build -d
bash scripts/compose.sh -f compose.production.yaml run --rm migrate pnpm admin:bootstrap --name="..." --email="..." --phone="..." --confirm=BOOTSTRAP_ADMIN
```

`config --quiet` báo ngay biến bắt buộc còn thiếu. `migrate` chạy migration và `infra:init` (queue, kiểm tra bucket, CORS); worker và web chỉ chạy sau khi nó thành công. Không seed dữ liệu; tài khoản Admin đầu tiên tạo bằng `admin:bootstrap` (thư kích hoạt gửi tới email đã nhập, nên SMTP phải chạy được).

Kiểm tra: `https://<domain>/health/ready` trả `ready`; Admin → Sức khỏe hệ thống (máy quét hiện “Không triển khai”); tải ảnh đại diện và thấy tệp trong bucket; gửi một thư thật. Xong thì bật proxy Cloudflare (mây cam) với SSL **Full (strict)**.

Realtime (ADR 0012): `GET /api/realtime` là luồng SSE dài. `infra/Caddyfile` đã loại đường dẫn này khỏi `encode` (nén làm đệm sự kiện); Caddy tự flush `text/event-stream`. Server gửi heartbeat 25 giây nên Cloudflare (timeout nhàn rỗi 100 giây) không cắt kết nối; không cần bật thêm tùy chọn nào trên Cloudflare. Kiểm tra sau deploy: đăng nhập giáo viên, DevTools → Network → `realtime` ở trạng thái `pending` và nhận `: ping` mỗi 25 giây.

Cập nhật phiên bản: dùng deploy tự động bên dưới. Không build image trên VPS (2 CPU mất ~8 phút và tốn RAM của web đang chạy).

## Deploy tự động qua GitHub Actions

Merge PR vào `main` kích hoạt [Deploy production](../../.github/workflows/deploy.yml). Có thể chạy lại từ Actions → _Deploy production_ → _Run workflow_ và chọn `main`. Cả hai cách dùng cùng cổng kiểm tra.

1. Workflow gọi [Foundation checks](../../.github/workflows/ci.yml) trên đúng SHA đã kích hoạt deploy. `quality` và `integration` phải thành công trước khi build image phát hành, đồng bộ mã hoặc SSH. Job `integration` tổng hợp kết quả backend và bốn shard Playwright chạy trên các runner độc lập. Mỗi shard có PostgreSQL, RustFS và Mailpit riêng. Job `docker` của CI bỏ qua trên `main` vì lượt phát hành sẽ tự build image.
2. Job phát hành chạy tuần tự. Nó so SHA đã kiểm tra với HEAD hiện tại của `main` khi đến lượt và trước khi SSH. Nếu đã có commit mới, job kết thúc trước khi đồng bộ mã trên máy chủ.
3. Job dùng Docker Bake để build ba image `web`, `worker`, `migrate` trong cùng một lượt và đẩy vào `ghcr.io/<owner>/qllh-*:<SHA>`. Nó đồng bộ đúng mã nguồn của SHA đó vào `/srv/qllh`, giữ env, `.deployed-commit` và `backups/`. Máy chủ dùng token ngắn hạn của lượt chạy để kéo image và xóa cấu hình đăng nhập khi kết thúc.
4. [Script deploy](../../scripts/deploy-server.sh) kiểm tra migration, chụp database khi cần rồi chạy Compose. Cả web lẫn worker phải ở trạng thái `running` và `healthy`. Sau đó workflow kiểm tra thêm `https://<domain>/health/ready` từ ngoài.

**Cài đặt GitHub do chủ dự án thực hiện.** Bảo vệ nhánh `main` bằng ruleset hoặc branch protection. Yêu cầu PR, đặt `quality` và `integration` là required checks của GitHub Actions, yêu cầu cập nhật với nhánh đích và chặn force push. Trong Settings → Environments → `production` → Deployment branches and tags, chọn _Selected branches and tags_ và chỉ cho phép nhánh `main`. Duyệt thời điểm bảo trì trước khi đưa migration unsafe lên `main`.

Image `worker`/`migrate` chạy TypeScript bằng `tsx` nên không chứa bản build Next.js; mỗi lần deploy server chỉ kéo phần thay đổi (mã nguồn và bản build web), lớp `node_modules` chỉ kéo lại khi `pnpm-lock.yaml` đổi.

**Cài đặt một lần** (chủ dự án tự chạy trên máy mình, cần `gh auth login` và SSH được vào server):

```sh
DEPLOY_HOST=<IP server> ADMIN_KEY=<khóa SSH hiện dùng> bash scripts/setup-deploy-github.sh
```

Script tạo khóa SSH riêng `~/.ssh/qllh_github_deploy`, thêm vào `authorized_keys` của server với `restrict,command=".../scripts/deploy-gate.sh"` (khóa này chỉ đồng bộ mã và chạy deploy, không mở được shell), chép hai script deploy lên server rồi lưu `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST`, `DEPLOY_USER` vào GitHub Secrets. Thu hồi: xóa dòng `github-actions-qllh-deploy` trong `~/.ssh/authorized_keys` của server.

Quay lại bản trước bằng tay (trên server, `<commit>` là 7 ký tự của bản trước, xem `docker images qllh-web`):

```sh
for s in web worker migrate; do docker tag qllh-$s:<commit> qllh-$s:latest; done
bash scripts/compose.sh -f compose.production.yaml up -d --no-build --no-deps worker web
echo "<commit> $(date -Iseconds)" > .deployed-commit
```

`--no-deps` để không chạy lại `migrate` của bản cũ.

## Chuyển sang máy chủ hoặc tài khoản Azure khác

Giữ nguyên database, env và bucket R2: làm theo [chuyen-may-chu.md](chuyen-may-chu.md). Không chạy worker ở hai máy cùng lúc.

## Migration và quay lại bản trước

Quay lại bản trước chỉ đổi image, giữ schema hiện tại. Với migration tương thích ngược, web và worker cũ tiếp tục hoạt động trong lúc migrate. Phát triển migration tương thích ngược theo các bước sau.

1. **Chỉ thêm, rồi mới bớt.** Đợt 1: thêm cột/bảng (cột mới cho phép NULL hoặc có `DEFAULT`), mã ghi cả hai nơi nếu cần. Đợt 2, ở lần deploy sau khi đợt 1 đã chạy ổn: mới xóa/đổi tên cột, thêm `NOT NULL` hay ràng buộc.
2. **Khai báo khi có câu lệnh rủi ro.** `tests/unit/migration-safety.test.ts` chặn `DROP`, `RENAME`, `SET NOT NULL`, đổi kiểu cột, thêm cột `NOT NULL` không `DEFAULT`, thêm ràng buộc lên bảng cũ… nếu migration chưa có một trong hai dòng:

   ```sql
   -- @rollback safe: <vì sao bản trước vẫn chạy, ví dụ cột đã bỏ dùng từ bản abc1234>
   -- @rollback unsafe: <vì sao không quay lại được>
   ```

3. **Diễn tập.** PR có migration mới thì CI chạy test tích hợp của nhánh đích trên schema mới (`scripts/rollback-rehearsal.sh`). Chạy tay với database thử đã migrate: `bash scripts/rollback-rehearsal.sh origin/main`.

Khi deploy, script đối chiếu migration với `_prisma_migrations` và kéo đủ image mới trước khi dừng dịch vụ.

- **Migration tương thích ngược.** Với database đang dùng, chụp bằng `pg_dump` trước khi cập nhật image. Nếu deploy lỗi và trạng thái migration xác định được, quay về image trước bằng `--no-deps` để tránh chạy lại migrate.
- **Migration unsafe đang chờ.** Dừng web và worker rồi kiểm tra trạng thái của từng container trước khi chụp. Nếu còn nguồn ghi bên ngoài Compose, chủ dự án phải dừng nguồn đó trước khi triển khai. Script kiểm mục lục bằng `pg_restore --list` trước khi chạy migrate. Nếu chụp lỗi, script bật lại các container cũ đã chạy trước đó và báo deploy thất bại.
- **Migration unsafe đã bắt đầu hoặc chưa xác định được trạng thái database.** Giữ web và worker dừng để kiểm tra. Một dòng chưa có `finished_at` và chưa được đánh dấu hoàn tác đủ để chặn việc quay về image cũ. Dấu bảo trì trong `backups/pre-migrate/.unsafe-cutover` giữ đường dẫn bản chụp và tag cũ qua các lần chạy lại. Đối chiếu schema rồi sửa tiến, hoặc xin chủ dự án duyệt phục hồi từ bản chụp mà script in ra.
- Bản chụp nằm ở `/srv/qllh/backups/pre-migrate/`, chỉ chủ tệp đọc được. Sau khi deploy thành công, script giữ 5 bản mới nhất và dọn tag image cũ trong cùng lượt deploy.

Bản chụp này nằm cùng máy và không mã hóa, chỉ để quay lại nhanh; **không thay thế** backup ngoài VPS ở mục dưới. Migration `unsafe` hoặc sửa dữ liệu hàng loạt: chạy thêm `pnpm backup` trước khi merge vào `main`.

Phục hồi bản chụp (trên server). **Dữ liệu ghi sau lúc chụp không còn trong database đang dùng**; tệp tải lên R2 sau lúc đó thành tệp mồ côi:

```sh
CONFIRM_RESTORE=yes bash scripts/restore-snapshot.sh backups/pre-migrate/<tệp>.dump <commit trước>
```

Script nạp vào database mới, dừng web, worker và migrate rồi đổi tên database. Database lỗi được giữ với tên `qllh_before_restore_<giờ UTC>` để đối chiếu. Sau khi khởi động image cũ, kiểm tra cả web và worker.

Migration lỗi giữa chừng làm Prisma chặn các lượt migrate sau (`P3009`). Chỉ đánh dấu đã hoàn tác sau khi đã đối chiếu và xác nhận các thay đổi của migration lỗi đã được hoàn tác. Sửa nguyên nhân trước khi thử lại.

```sh
bash scripts/compose.sh -f compose.production.yaml run --rm migrate pnpm --filter @qllh/database exec prisma migrate resolve --rolled-back <tên migration>
```

## Backup và phục hồi

`pnpm backup` (`scripts/backup.sh`): `pg_dump` PostgreSQL, chép toàn bộ bucket R2 bằng image `rclone/rclone`, nén, mã hóa bằng `age`, `scp` ra máy ngoài VPS và ghi `BackupRunSummary` (Admin thấy lần sao lưu gần nhất). Không cần dừng web/worker. Đặt `AGE_RECIPIENT`, `BACKUP_TARGET=user@host:/thu-muc`, tùy chọn `BACKUP_LOCATION_ALIAS`. Lập lịch hằng ngày bằng cron của VPS, ví dụ 02:30 giờ Việt Nam (cron chạy theo UTC):

```cron
30 19 * * * cd /srv/qllh && AGE_RECIPIENT=age1... BACKUP_TARGET=backup@host:/srv/qllh-backups bash scripts/backup.sh >> /var/log/qllh-backup.log 2>&1
```

`pnpm restore` (`scripts/restore.sh`) yêu cầu `RESTORE_ARCHIVE`, `AGE_IDENTITY`, `RESTORE_TO_EMPTY=yes`, và chỉ chạy khi database chưa có bảng **và** bucket R2 trong `backend/.env` chưa có đối tượng (khôi phục vào bucket mới, token có quyền ghi). Khôi phục dump không chạy init lại đè schema. Đối chiếu bảng, queue, bucket và health trước khi mở web/worker. Giữ khóa age ngoài VPS; thử khôi phục trước khi nhận dữ liệu thật và mỗi tháng.

## Bật lại quét virus

Thêm dịch vụ `scanner` (như `compose.yaml`) vào `compose.production.yaml`, bỏ `VIRUS_SCANNER: none`, đặt `CLAMAV_HOST: scanner`, thêm volume `virusdb`. Bắt buộc trước khi mở upload tài liệu/bài tập/bài nộp ([ADR 0005](../adr/0005-production-deploy-r2-no-scanner.md)).
