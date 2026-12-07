# QLLH · Lớp nhỏ

Khung hệ thống quản lý lớp học Việt–Trung. **Chỉ dựng khung**: giao diện xem trước, theme/i18n, adapter xác thực, database nền, email worker và kho S3. Chưa triển khai các cổng nghiệp vụ, tuyển sinh, điểm danh, bài tập hay học phí. Dữ liệu trên giao diện là mẫu, nút đăng nhập chưa kích hoạt.

Mọi lần code liên quan tệp/media phải tuân thủ [Quy tắc lưu trữ QLLH V1](docs/01-phan-tich/quy-tac-luu-tru-v1.md). Đích triển khai thật là **Cloudflare R2 Standard**; RustFS và các template backup hiện tại chỉ phục vụ scaffold local, cần điều chỉnh trước khi chạy dữ liệu thật.

## Cấu trúc đã chốt

```text
frontend/                Next.js, giao diện và HTTP adapters mỏng
  src/app/               Routes và màn hình mẫu
  src/components/        Component của ứng dụng
  ui/                    UI dùng chung trên Base UI
  i18n/                  Từ điển Việt / Trung giản thể
  .env                   Cấu hình public (Git bỏ qua)
backend/                 Mã máy chủ của cùng modular monolith
  src/auth.ts            Better Auth adapter
  src/index.ts           Email worker, health
  src/modules/           Điểm mở rộng nghiệp vụ
  database/              Prisma, migration, tenant context
  domain/                Kiểu và hợp đồng dùng chung, không phụ thuộc máy chủ
  services/              Email, queue, S3, logging
  scripts/               Khởi tạo hạ tầng
  .env                   Cấu hình máy chủ và secrets (Git bỏ qua)
docs/                    Tài liệu theo nhóm trong ảnh yêu cầu
infra/                   PostgreSQL bootstrap, Caddy
scripts/                 Docker, backup và restore
tests/                   Unit, integration, E2E
```

## Chạy bằng Docker

Yêu cầu Docker Desktop/Engine đang chạy. Sao chép hai file mẫu trước lần chạy đầu:

```sh
cp frontend/.env.example frontend/.env
cp backend/.env.example backend/.env
bash scripts/compose.sh up --build -d
```

Mở [giao diện mẫu](http://localhost:3000), [Mailpit](http://localhost:8025) và [RustFS console](http://localhost:9001). Container database và kho chỉ bind localhost trong môi trường phát triển. Không có tài khoản demo hoặc dữ liệu nghiệp vụ được seed.

## Phát triển trực tiếp

Node.js 24+ (Docker dùng Node 26 LTS), pnpm 11.22.0:

```sh
pnpm install --frozen-lockfile
pnpm db:generate
bash scripts/compose.sh up -d db storage mailpit
bash scripts/compose.sh run --rm migrate
pnpm dev
```

Frontend tự đọc `frontend/.env`; Next config nạp `backend/.env` chỉ cho server. Worker đọc `backend/.env`. Không đặt secrets vào biến `NEXT_PUBLIC_*`.

## Kiểm tra

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:integration
pnpm test:e2e
```

Integration cần hạ tầng đã migrate. E2E tự chạy Next.js local và chỉ kiểm tra bộ khung. Đọc [mục lục docs](docs/README.md), [hướng dẫn AI](docs/HUONG-DAN-AI.md) và [triển khai](docs/06-deployment/README.md) trước khi phát triển thêm.
