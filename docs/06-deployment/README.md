# Docker và triển khai

## Env

Chỉ có `frontend/.env` (public configuration) và `backend/.env` (database, auth, SMTP, S3 và Compose). Hai `.env.example` được commit. Compose lấy nội suy bằng hai `--env-file`; wrapper `scripts/compose.sh` đã thêm sẵn. Không tạo root `.env`.

Next local đọc backend env trong `next.config.ts` trên server; worker tự đọc `backend/.env`. Container nhận biến tại runtime qua env_file. Không COPY env vào image. Dùng secret ngẫu nhiên URL-safe; thay mật khẩu DB cần đổi role trong DB cùng lúc, không chỉ sửa env trên volume cũ. M01 thêm `CLAMAV_HOST/PORT` và tùy chọn Google OAuth; production phải chọn scanner/provider và quản lý credential riêng.

## VPS

**Chưa dùng template hiện tại để chạy dữ liệu thật:** [quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md) yêu cầu R2 Standard và bucket public/private. Compose production hiện còn kế thừa RustFS của bộ khung; cần điều chỉnh endpoint/bucket/CDN, quyền và quy trình kiểm tra/quét mã độc trước triển khai thật. Việc ghi nhận quy tắc chưa thực hiện các thay đổi hạ tầng đó.

Trỏ DNS, mở 80/443, đặt APP_DOMAIN, BETTER_AUTH_URL=https://domain và cấu hình SMTP thật trong backend env. File production dùng riêng:

```sh
bash scripts/compose.sh -f compose.production.yaml config --quiet
bash scripts/compose.sh -f compose.production.yaml up --build -d
```

Production không có Mailpit, không publish DB/S3; Caddy cấp HTTPS. Web image standalone chạy non-root; worker non-root; root filesystem chỉ đọc với tmpfs cần thiết. Worker và web chỉ chạy sau migration và khởi tạo bucket thành công. Chưa deploy VPS trong lần dựng khung này.

## Backup và phục hồi

Quy định hiện hành yêu cầu sao lưu PostgreSQL và tệp vào kho độc lập, thử khôi phục trước chạy thật. Các script dưới đây mới là template cho volume RustFS local; phải bổ sung luồng sao lưu/khôi phục R2 sang kho độc lập khi triển khai R2.

Scripts dùng `pg_dump`, snapshot volume S3 khi dừng ghi, `age` để mã hóa và `scp` ra máy ngoài VPS. Cài age, đặt AGE_RECIPIENT và BACKUP_TARGET; chạy `pnpm backup`. Lập lịch bằng cron/systemd của VPS khi triển khai thật (chưa tự cài lịch).

`pnpm restore` yêu cầu RESTORE_ARCHIVE, AGE_IDENTITY và RESTORE_TO_EMPTY=yes; chỉ nhận stack khôi phục có database/volume trống. Khôi phục dump không chạy init lại đè schema. Đối chiếu bảng, queue, bucket và health trước mở web/worker. Giữ khóa age ngoài VPS, thử phục hồi mỗi tháng. Script là nền vận hành, cần kiểm chứng trên hạ tầng đích.
