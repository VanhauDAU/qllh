# QLLH · Lớp nhỏ

Hệ thống quản lý lớp học Việt–Trung (modular monolith: Next.js + worker, PostgreSQL).

## Trạng thái hiện tại

| Phần                    | Phạm vi                                                                                                                                                       | Trạng thái                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| M01                     | Danh tính, workspace, ba cổng Admin/Giáo viên/Học viên, TOTP Admin, email, ảnh qua pipeline quét/xử lý                                                        | Hoàn thành 09/12/2026 — [trạng thái](docs/02-tong-quan/m01-trang-thai-trien-khai.md)                                                    |
| M02                     | Khóa học, lớp học, tuyển sinh, lời mời, giáo viên cấp tài khoản học viên ([ADR 0009](docs/adr/0009-student-account-provisioning.md))                          | Hoàn thành 10/12/2026 — [trạng thái](docs/02-tong-quan/m02-trang-thai-trien-khai.md)                                                    |
| M03                     | Học viên, lịch học, điểm danh, báo vắng                                                                                                                       | Hoàn thành 10/12/2026 — [trạng thái](docs/02-tong-quan/m03-trang-thai-trien-khai.md)                                                    |
| M04                     | Lưu trữ tệp, kho tài liệu, chia sẻ theo phiên bản; **Nhận xét theo buổi thay cho nhật ký buổi học** ([ADR 0013](docs/adr/0013-thay-nhat-ky-bang-nhan-xet.md)) | Chủ dự án đánh dấu hoàn thành 11/12/2026; một số bằng chứng AT còn thiếu — [trạng thái](docs/02-tong-quan/m04-trang-thai-trien-khai.md) |
| Google Meet giai đoạn 1 | Kết nối Google, tạo link Meet cho lớp/buổi ([ADR 0008](docs/adr/0008-google-meet-integration.md))                                                             | Đã có code — [trạng thái](docs/02-tong-quan/google-meet-trang-thai-trien-khai.md); giai đoạn 2 (ghi hình/Drive) chưa thiết kế           |
| Realtime                | Thông báo tức thì SSE + LISTEN/NOTIFY, màn hình tự làm mới ([ADR 0012](docs/adr/0012-realtime-sse-notifications.md))                                          | Đã có code — [thiết kế](docs/02-tong-quan/realtime-thiet-ke-chi-tiet.md)                                                                |
| M05                     | Bài tập, bài nộp, chấm điểm ([ADR 0011](docs/adr/0011-m05-assignments-grading.md))                                                                            | **Chưa triển khai** — ADR đang ở trạng thái Proposed, chờ duyệt                                                                         |

"Hoàn thành" ở trên là mốc nghiệp vụ do chủ dự án xác nhận, **không** đồng nghĩa đã sẵn sàng production. Cần phân biệt bốn mức: _đã có code_ → _quality gate và integration/E2E xanh trên CI_ → _đã deploy_ → _sẵn sàng vận hành dữ liệu thật_. Tại lần rà soát 12/12/2026, CI quality xanh nhưng E2E còn lỗi và workflow deploy production chưa chạy thành công (thiếu GitHub Secrets cho SSH); xem [triển khai](docs/06-deployment/README.md). Học phí đầy đủ, bài tập và điểm chưa triển khai; nhật ký buổi học đã bị gỡ theo ADR 0013 — không thêm lại.

Mọi lần code liên quan tệp/media phải tuân thủ [Quy tắc lưu trữ QLLH V1](docs/01-phan-tich/quy-tac-luu-tru-v1.md). Đích triển khai thật là **Cloudflare R2 Standard**; RustFS và các template backup hiện tại chỉ phục vụ scaffold local, cần điều chỉnh trước khi chạy dữ liệu thật.

## Cấu trúc đã chốt

```text
frontend/                Next.js, giao diện và HTTP adapters mỏng
  src/app/(portals)/     Routes học viên, giáo viên, admin
  src/features/portals/  Form và luồng dùng chung của ba cổng
  src/components/        Component của ứng dụng
  ui/                    UI dùng chung trên Base UI
  i18n/                  Từ điển Việt / Trung giản thể
  .env                   Cấu hình public (Git bỏ qua)
backend/                 Mã máy chủ của cùng modular monolith
  src/auth.ts            Better Auth adapter
  src/index.ts           Email worker, health
  src/modules/           Điểm mở rộng nghiệp vụ
  src/portals/           Adapter quyền truy cập theo cổng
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

Mở các cổng [học viên](http://localhost:3000/hocvien), [giáo viên](http://localhost:3000/giaovien), [admin](http://localhost:3000/admin), cùng [Mailpit](http://localhost:8025) và [RustFS console](http://localhost:9001). Container database và kho chỉ bind localhost trong môi trường phát triển. Không có tài khoản demo hoặc dữ liệu nghiệp vụ được seed.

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

Integration cần hạ tầng đã migrate. E2E tự chạy Next.js local. Đọc [mục lục docs](docs/README.md), [hướng dẫn AI](docs/HUONG-DAN-AI.md), [quy ước Git](docs/05-huong-dan/quy-uoc-git.md) và [triển khai](docs/06-deployment/README.md) trước khi phát triển thêm.
