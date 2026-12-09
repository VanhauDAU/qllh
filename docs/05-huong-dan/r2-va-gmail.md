# Dùng Cloudflare R2 và gửi thư thật qua Gmail

Hướng dẫn này dùng khi chạy stack Docker (`scripts/compose.sh`) với kho ảnh trên **R2 Standard** và thư gửi thật qua **Gmail**. Mặc định local vẫn là RustFS và Mailpit. Quy định lưu trữ: [quy-tac-luu-tru-v1.md](../01-phan-tich/quy-tac-luu-tru-v1.md). Bucket luôn private; trình duyệt chỉ tải lên bằng signed URL 5 phút.

Mọi giá trị bí mật chỉ điền vào `backend/.env` trên máy bạn. Không commit tệp này và không dán giá trị vào issue, PR hay chat.

## 1. Tạo bucket R2 riêng cho dev

1. Cloudflare Dashboard → **R2 Object Storage** → **Create bucket**.
2. Đặt tên riêng cho môi trường dev (ví dụ `qllh-dev`), location **Automatic**, storage class **Standard**.
3. Không bật **Public access** (không bật `r2.dev`, không gắn custom domain). Ảnh chỉ được mở qua signed URL.
4. Ghi lại **Account ID** (hiển thị ở trang R2). Endpoint S3 có dạng `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.

## 2. Tạo API token

1. R2 → **Manage R2 API Tokens** → **Create API token**.
2. Quyền: **Object Read & Write**, giới hạn vào bucket vừa tạo.
3. Nếu muốn worker tự đặt CORS (mục 3), token cần thêm quyền **Admin Read & Write**. Không có quyền này thì worker chỉ ghi cảnh báo; khi đó hãy đặt CORS bằng tay.
4. Lưu **Access Key ID** và **Secret Access Key** (chỉ hiện một lần).

Token chỉ có quyền đối tượng thì không tạo được bucket: nếu bucket chưa có, `infra:init` dừng với thông báo nêu rõ bucket, host và mã HTTP. Worker vẫn chạy và ghi lỗi `storage setup failed`.

## 3. CORS cho bucket

Bucket → **Settings** → **CORS Policy** → **Add CORS policy**, dán:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 600
  }
]
```

Thêm origin khác (ví dụ domain thật) vào `AllowedOrigins` và vào `STORAGE_CORS_ORIGINS` (phân tách dấu phẩy). CORS không làm bucket công khai.

## 4. Mật khẩu ứng dụng Gmail

1. Tài khoản Google → **Bảo mật** → bật **Xác minh 2 bước**.
2. Vào **Mật khẩu ứng dụng** (App passwords), tạo mật khẩu mới, đặt tên `QLLH`.
3. Lưu mật khẩu 16 ký tự. Không dùng mật khẩu đăng nhập Gmail.

Giới hạn: tài khoản Gmail cá nhân gửi được khoảng **500 người nhận mỗi ngày**; vượt mức Google tạm khóa gửi khoảng 24 giờ. Thư có thể vào mục Spam vì địa chỉ gửi là Gmail. Chỉ dùng cho dev/thử nghiệm; khi triển khai thật dùng dịch vụ gửi thư có domain riêng.

## 5. Điền `backend/.env`

Bỏ dấu `#` ở hai khối mẫu cuối [`backend/.env.example`](../../backend/.env.example) rồi điền giá trị thật:

| Biến                                | Giá trị                                                     |
| ----------------------------------- | ----------------------------------------------------------- |
| `S3_ENDPOINT`, `DOCKER_S3_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`             |
| `S3_PUBLIC_ENDPOINT`                | Cùng URL R2 (bỏ trống thì compose lấy `DOCKER_S3_ENDPOINT`) |
| `S3_REGION`                         | `auto`                                                      |
| `S3_BUCKET`                         | Tên bucket dev                                              |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY`    | Khóa của API token                                          |
| `STORAGE_CORS_ORIGINS`              | `http://localhost:3000`                                     |
| `SMTP_HOST`, `DOCKER_SMTP_HOST`     | `smtp.gmail.com`                                            |
| `SMTP_PORT`, `SMTP_SECURE`          | `465`, `true`                                               |
| `SMTP_USER`                         | Địa chỉ Gmail                                               |
| `SMTP_PASSWORD`                     | Mật khẩu ứng dụng 16 ký tự                                  |
| `SMTP_FROM`                         | `"QLLH <địa chỉ Gmail>"`                                    |

Vì sao có `DOCKER_*`: `S3_ENDPOINT`/`SMTP_HOST` trong `backend/.env` dành cho tiến trình chạy trên máy (`localhost`). Container web/worker đọc `DOCKER_S3_ENDPOINT`/`DOCKER_SMTP_HOST`; bỏ trống thì dùng RustFS/Mailpit trong Docker.

## 6. Chạy lại

```bash
bash scripts/compose.sh up -d --build web worker
```

Kiểm tra: tải ảnh lớp ở cổng giáo viên rồi xem tệp xuất hiện trong bucket; gửi đơn tuyển sinh rồi xem thư xác minh trong hộp thư. Log worker: `bash scripts/compose.sh logs -f worker`.

## Lưu ý

- `pnpm test:integration` và E2E tạo/xóa dữ liệu kho và đọc Mailpit, nên cần RustFS + Mailpit local. Trả các dòng `S3_*`, `SMTP_*` về mặc định trước khi chạy kiểm thử.
- Quay lại local: comment các dòng R2/Gmail, chạy lại lệnh ở mục 6.
- R2 dev là kho riêng; không dùng chung bucket với môi trường thật.
