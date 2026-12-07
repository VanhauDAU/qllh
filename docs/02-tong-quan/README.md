# Tổng quan kỹ thuật

Next.js 16, React 19.3, TypeScript strict, Node 26 LTS trong Docker, pnpm workspace/Turborepo, PostgreSQL 18, Prisma 7, Better Auth, pg-boss, RustFS/S3 và Nodemailer. UI: Tailwind 4, Base UI/shadcn Nova, Lucide, next-intl.

`frontend/` sở hữu trình bày và HTTP entrypoints. `backend/` sở hữu cấu hình auth, database, worker, services và nghiệp vụ tương lai. Đây là **một modular monolith**: web gọi trực tiếp backend package, worker dùng cùng package, không có API server NestJS riêng.

Luồng nền: browser → Next Route Handler/Server Action → backend service → PostgreSQL/S3. Email: backend service → pg-boss trong PostgreSQL → backend worker → SMTP.

Database runtime dùng role không sở hữu bảng. Migration dùng role quản trị riêng. Frontend client chỉ import domain/UI/i18n; server secrets không đi vào bundle browser.
