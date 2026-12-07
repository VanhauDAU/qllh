# ADR 0001 — Khung dự án và tổ chức thư mục

Trạng thái: Accepted, 08/12/2026.

Phần lựa chọn lưu trữ triển khai thật đã được [ADR 0002](0002-storage-policy-v1.md) thay thế bằng Cloudflare R2 Standard theo quy tắc V1 của chủ dự án. Các nội dung dưới đây giữ lại lịch sử quyết định ban đầu; RustFS chỉ còn là hạ tầng local/test.

Quyết định: giữ Next.js full-stack modular monolith + worker, một workspace TypeScript. Hai thư mục sản phẩm cấp cao là frontend và backend. Tách thư mục để rõ trách nhiệm, chưa thêm backend HTTP process riêng. Frontend server adapter import backend trực tiếp.

Env nằm trong frontend/backend, không ở root. Compose nội suy bằng file backend rồi frontend; secrets chỉ ở backend. Public config frontend phải có tiền tố NEXT_PUBLIC và an toàn để lộ.

Docs theo 01-phan-tich đến 08-frontend, adr/archive/assets. Giữ README và HUONG-DAN-AI làm mục lục/quy ước. Chỉ dựng khung và mẫu UI, chưa có nghiệp vụ hoặc seed.

Stack đã chọn: Node 26 LTS, Next 16, React 19.3, Tailwind 4, Base UI/shadcn Nova, next-intl, PostgreSQL 18/Prisma 7, Better Auth, pg-boss, RustFS và SMTP. Khóa phiên bản trong lockfile; không dùng Prisma 8 RC. Theme và i18n được tích hợp ngay từ đầu.
