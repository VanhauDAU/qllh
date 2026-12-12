# Chuyển production sang máy chủ hoặc tài khoản Azure khác

Dùng khi đổi tài khoản Azure, đổi nhà cung cấp VPS hoặc dựng lại máy ảo mà **giữ nguyên dữ liệu**. Deploy hằng ngày và sao lưu: [README](README.md).

Trạng thái: chuỗi `pg_dump` → `pg_restore` và truy vấn đếm dòng đã thử ngày 12/12/2026 từ database local sang PostgreSQL 18 trống (đủ 116 bảng, khớp số dòng, quyền `qllh_app`, RLS). **Chưa diễn tập toàn bộ quy trình trên máy chủ thật.**

## Cái gì phải chuyển

| Thành phần                                 | Nằm ở đâu        | Việc cần làm                                       |
| ------------------------------------------ | ---------------- | -------------------------------------------------- |
| PostgreSQL                                 | Máy ảo           | Dump và khôi phục (bước B3–B5)                     |
| `backend/.env`, `frontend/.env`            | Máy ảo           | Chép nguyên, **không tạo khóa mới** (A5)           |
| Chứng chỉ HTTPS (volume `qllh_caddy_data`) | Máy ảo           | Chép để có HTTPS ngay (A6); thiếu thì Caddy tự xin |
| Lịch cron sao lưu                          | Máy ảo           | Đặt lại trên máy mới                               |
| Tệp tải lên                                | Cloudflare R2    | Giữ nguyên                                         |
| Gửi thư, Google OAuth                      | Resend, Google   | Giữ nguyên vì domain không đổi                     |
| Bản ghi A của domain                       | Nhà cung cấp DNS | Đổi sang IP mới (B7)                               |

## Chỉ đổi tài khoản Azure

- **Pay-As-You-Go:** [chuyển quyền thanh toán](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/subscription-transfer) của subscription sang tài khoản mới. Máy ảo giữ nguyên, thường không gián đoạn, không cần làm các bước dưới.
- **Free Trial:** Azure không hỗ trợ chuyển. **Azure for Students:** không có trong danh sách hỗ trợ. Cả hai làm theo quy trình dưới đây.

Chuyển khi tài khoản cũ còn chạy. Subscription bị khóa thì máy ảo bị tắt và [có thể bị xóa hẳn sau 1–90 ngày](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/subscription-states). Bản chụp trong `/srv/qllh/backups` nằm cùng máy nên mất theo.

## Không được làm

- **Không đổi hoặc làm mất `backend/.env`.** Mất `DATA_ENCRYPTION_KEY` là mất dữ liệu đã mã hóa.
- **Không chạy worker ở hai máy cùng lúc.** Hai máy dùng chung bucket R2: worker có thể gửi thư trùng và xóa tệp mà database của nó không biết (`compareWorkspaceObjects`).
- **Không dùng `scripts/restore.sh`.** Script đó đòi bucket R2 trống, còn ở đây bucket giữ nguyên.
- **Không chọn máy ARM.** `deploy.yml` hiện chỉ build image x64.

## A. Chuẩn bị (web vẫn chạy)

Các lệnh chạy trên máy cá nhân, trong thư mục dự án.

1. **Tạo máy ảo:** Ubuntu 24.04 x64, tối thiểu 2 CPU / 4 GB RAM, IP công cộng tĩnh, user `deploy` đăng nhập bằng khóa SSH. Mở 22, 80, 443 TCP và 443 UDP.

2. **Đặt tên tắt** trong `~/.ssh/config`:

   ```
   Host qllh-old
     HostName <IP_CŨ>
     User deploy
     IdentityFile <khóa SSH quản trị>
     IdentitiesOnly yes
   Host qllh-new
     HostName <IP_MỚI>
     User deploy
     IdentityFile <khóa SSH quản trị>
     IdentitiesOnly yes
   ```

3. **Cài máy mới:**

   ```sh
   ssh -t qllh-new 'sudo apt-get update && sudo apt-get install -y rsync age curl && curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker deploy && sudo install -d -o deploy -g deploy /srv/qllh'
   ```

4. **Chép mã nguồn:**

   ```sh
   git fetch origin && git archive origin/main | ssh qllh-new 'tar -x -C /srv/qllh'
   ```

5. **Chép env.** Lưu thêm một bản vào trình quản lý mật khẩu.

   ```sh
   ssh qllh-old 'tar -C /srv/qllh -cf - backend/.env frontend/.env' | ssh qllh-new 'tar -C /srv/qllh -xpf - && chmod 600 /srv/qllh/backend/.env /srv/qllh/frontend/.env'
   ```

6. **Chép chứng chỉ HTTPS.** Sau đó Compose có thể cảnh báo volume không do nó tạo; bỏ qua được.

   ```sh
   ssh qllh-old 'docker run --rm -v qllh_caddy_data:/d alpine tar -C /d -cf - .' | ssh qllh-new 'docker run --rm -i -v qllh_caddy_data:/d alpine tar -C /d -xpf -'
   ```

7. **Chỉ bật database**, chưa bật web và worker:

   ```sh
   ssh qllh-new 'cd /srv/qllh && bash scripts/compose.sh -f compose.production.yaml up -d --wait db'
   ```

8. **Hạ TTL** bản ghi A của domain xuống 300 giây, trước ngày chuyển ít nhất một ngày.

## B. Chuyển chính thức (dự kiến gián đoạn 10–20 phút)

1. **Khóa deploy** khi không có lượt nào đang chạy:

   ```sh
   gh run list --workflow deploy.yml -L 3
   gh workflow disable deploy.yml
   ```

2. **Dừng web và worker cũ** để không còn dữ liệu mới:

   ```sh
   ssh qllh-old 'cd /srv/qllh && bash scripts/compose.sh -f compose.production.yaml stop web worker'
   ```

3. **Dump database** về máy cá nhân. Tệp chứa dữ liệu thật và không mã hóa: không gửi đi nơi khác, xóa khi không cần.

   ```sh
   mkdir -p ~/qllh-migrate && chmod 700 ~/qllh-migrate
   ssh qllh-old 'cd /srv/qllh && bash scripts/compose.sh -f compose.production.yaml exec -T db pg_dump -U qllh -d qllh --format=custom' > ~/qllh-migrate/final.dump
   ```

4. **Khôi phục vào máy mới**, lệnh phải kết thúc không báo lỗi:

   ```sh
   ssh qllh-new 'cd /srv/qllh && bash scripts/compose.sh -f compose.production.yaml exec -T db pg_restore -U qllh -d qllh --exit-on-error' < ~/qllh-migrate/final.dump
   ```

   Lỗi giữa chừng thì làm trống database của **máy mới** rồi chạy lại bước này. Không bao giờ chạy lệnh dưới với `qllh-old`:

   ```sh
   ssh qllh-new 'cd /srv/qllh && bash scripts/compose.sh -f compose.production.yaml rm -sf db && docker volume rm qllh_database && bash scripts/compose.sh -f compose.production.yaml up -d --wait db'
   ```

5. **So số dòng của mọi bảng:**

   ```sh
   cat > ~/qllh-migrate/count.sql <<'SQL'
   SELECT table_schema||'.'||table_name||'='||(xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
   FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema IN ('public','pgboss') ORDER BY 1;
   SQL
   for h in old new; do ssh qllh-$h 'cd /srv/qllh && bash scripts/compose.sh -f compose.production.yaml exec -T db psql -U qllh -d qllh -At' < ~/qllh-migrate/count.sql > ~/qllh-migrate/$h.txt; done
   wc -l ~/qllh-migrate/old.txt ~/qllh-migrate/new.txt
   diff ~/qllh-migrate/old.txt ~/qllh-migrate/new.txt && echo "KHỚP"
   ```

   Chỉ đi tiếp khi hiện `KHỚP` và cả hai tệp có hơn 100 dòng.

6. **Trỏ GitHub Actions sang máy mới.** Không chạy bước này trước khi khôi phục xong: một lượt deploy lúc đó sẽ bật worker trên database trống.

   ```sh
   DEPLOY_HOST=<IP_MỚI> ADMIN_KEY=<khóa SSH quản trị> bash scripts/setup-deploy-github.sh
   ```

7. **Đổi bản ghi A** của domain sang IP mới. Giữ nguyên các bản ghi gửi thư của Resend.

8. **Mở lại workflow và deploy:**

   ```sh
   gh workflow enable deploy.yml && gh workflow run deploy.yml --ref main
   ```

   Nếu chỉ bước _Health check_ báo đỏ, có thể DNS chưa cập nhật. Kiểm tra thẳng máy mới:

   ```sh
   curl --resolve <domain>:443:<IP_MỚI> https://<domain>/health/ready
   ```

## C. Kiểm tra

- Đăng nhập bằng tài khoản cũ, xem lớp, học viên và điểm danh.
- Mở một tệp cũ và tải lên một tệp mới.
- Gửi thử một email và tạo một link Google Meet.
- Admin → Sức khỏe hệ thống.
- Đặt lại cron sao lưu hằng ngày theo mục [Backup và phục hồi](README.md#backup-và-phục-hồi).

## Quay lại máy cũ

Chỉ khi người dùng **chưa** nhập dữ liệu mới ở máy mới; nếu đã nhập, quay lại sẽ mất phần đó.

1. Dừng web và worker ở máy mới (như B2, thay bằng `qllh-new`).
2. Đổi bản ghi A về IP cũ.
3. Chạy lại B6 với IP cũ.
4. Bật lại máy cũ:

   ```sh
   ssh qllh-old 'cd /srv/qllh && bash scripts/compose.sh -f compose.production.yaml start worker web'
   ```

Giữ máy cũ ít nhất 7 ngày. Trước khi xóa, kiểm tra máy đó không còn chạy dự án khác, rồi xóa `~/qllh-migrate` trên máy cá nhân.
