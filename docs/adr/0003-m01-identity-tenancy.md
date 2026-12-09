# ADR 0003 — Kiến trúc danh tính và tenant M01

Trạng thái: Accepted, 08/12/2026. Triển khai hoàn thành 09/12/2026; xem [trạng thái M01](../02-tong-quan/m01-trang-thai-trien-khai.md).

## Bối cảnh

SRS V1 đặt M01 làm nền tảng cho tài khoản, xác thực, phân quyền, workspace, quản trị và hồ sơ. Bộ khung hiện có Better Auth, PostgreSQL/Prisma, RLS thử nghiệm, pg-boss, SMTP và S3-compatible storage nhưng chưa triển khai workflow nghiệp vụ. Chủ dự án đã phê duyệt thiết kế M01 và toàn bộ quyết định mở ngày 08/12/2026.

## Quyết định

1. Giữ Next.js modular monolith + worker; không thêm API server hoặc microservice.
2. Better Auth sở hữu giao thức và bảng auth. Module `identity` bọc adapter để áp dụng provisioning, trạng thái tài khoản, Admin TOTP, giới hạn phiên, Google linking và audit.
3. Dữ liệu auth tối thiểu ở `User`; PII hồ sơ ở `UserProfile`; hồ sơ công khai dùng draft/revision riêng và không tự xuất bản.
4. Mọi bảng tenant mang `workspaceId`, bật RLS default-deny và dùng transaction-local context đã được server authorize. Không tin workspace ID từ client.
5. Admin chỉ đọc projection/tổng hợp và bảng control được phép; không có impersonation hoặc policy đọc dữ liệu lớp.
6. Email và tác vụ hậu kỳ dùng transactional outbox → pg-boss → worker. Lỗi SMTP không rollback nghiệp vụ đã commit.
7. Cấu hình Admin dùng registry/schema/safe bounds cố định; secret không vào database/UI; giới hạn tệp không vượt quy tắc lưu trữ V1.
8. Avatar và ảnh hỗ trợ dùng pipeline quarantine/scan/process. R2 Standard là đích production; RustFS chỉ local/test; PostgreSQL chỉ lưu metadata/quyền/trạng thái.
9. Locale M01 là `vi`, `en`, `zh-CN`; giao diện hỗ trợ Sáng/Tối/Theo thiết bị và mobile.
10. Admin đầu tiên được tạo bằng bootstrap command một lần, không dùng seed. Tối đa một Admin được bảo đảm bằng database constraint.
11. Các quyết định M01-A01–A07 trong thiết kế chi tiết được chấp nhận, gồm break-glass TOTP, password denylist offline, `CLOSURE_PENDING`, ảnh support 5 × 5 MB, role-change precondition registry, cổng bảo vệ trẻ em và adapter scanner/backup.

## Hệ quả

- M01 cần migration SQL thủ công cho partial index, constraint trigger, RLS, GRANT và audit append-only ngoài phần Prisma biểu diễn được.
- Route Handler/Server Action chỉ là adapter; transaction/policy nằm ở backend services.
- M01 phải có spike Better Auth cho session cap tương tác, Admin TOTP và Google linking trước khi triển khai toàn bộ auth.
- M01 triển khai một lát cắt media hẹp cho avatar/ảnh hỗ trợ; không mở kho tài liệu hoặc upload bài tập sớm.
- Mọi task phải truy xuất đến mã SRS, thiết kế, sequence diagram và test. Thiết kế được chấp nhận không có nghĩa code đã chạy hoặc production-ready.

## Liên kết

- [Thiết kế chi tiết M01](../02-tong-quan/m01-thiet-ke-chi-tiet.md)
- [Sơ đồ tuần tự M01](../02-tong-quan/m01-so-do-tuan-tu.md)
- [ADR 0001](0001-project-foundation.md)
- [ADR 0002](0002-storage-policy-v1.md)
