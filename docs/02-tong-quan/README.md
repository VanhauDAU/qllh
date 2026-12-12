# Tổng quan kỹ thuật

Next.js 16, React 19.3, TypeScript strict, Node 26 LTS trong Docker, pnpm workspace/Turborepo, PostgreSQL 18, Prisma 7, Better Auth, pg-boss và Nodemailer. UI: Tailwind 4, Base UI/shadcn Nova, Lucide, next-intl. Đích lưu trữ triển khai thật là Cloudflare R2 Standard; RustFS/S3 trong scaffold chỉ dùng local/test. Xem [quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md) và [ADR 0002](../adr/0002-storage-policy-v1.md).

`frontend/` sở hữu trình bày và HTTP entrypoints. `backend/` sở hữu cấu hình auth, database, worker, services và nghiệp vụ tương lai. Đây là **một modular monolith**: web gọi trực tiếp backend package, worker dùng cùng package, không có API server NestJS riêng.

Luồng nền: browser → Next Route Handler/Server Action → backend service → PostgreSQL/S3. Email: backend service → pg-boss trong PostgreSQL → backend worker → SMTP.

Database runtime dùng role không sở hữu bảng. Migration dùng role quản trị riêng. Frontend client chỉ import domain/UI/i18n; server secrets không đi vào bundle browser.

Milestone nền tảng: [thiết kế chi tiết M01](m01-thiet-ke-chi-tiet.md), [sơ đồ tuần tự](m01-so-do-tuan-tu.md) và [trạng thái triển khai](m01-trang-thai-trien-khai.md). M01 đã hoàn thành ngày 09/12/2026 (Accepted with evidence, kèm ngoại lệ ghi trong trạng thái triển khai). Milestone tiếp theo: M02.

Milestone khóa học/lớp/tuyển sinh: [thiết kế chi tiết M02](m02-thiet-ke-chi-tiet.md) (**Accepted** 09/12/2026, ADR 0004), đã hoàn thành ngày 10/12/2026 (chứng nhận trên local/CI; cổng production vẫn là E5) — xem [trạng thái triển khai M02](m02-trang-thai-trien-khai.md) và [phân công M02](m02-phan-cong.md). Milestone tiếp theo: M03.

Milestone vận hành lớp (học viên, lịch học, điểm danh, báo vắng): [thiết kế chi tiết M03](m03-thiet-ke-chi-tiet.md) — **Accepted** 10/12/2026 cùng [ADR 0006](../adr/0006-m03-schedule-attendance.md), đã hoàn thành ngày 10/12/2026 (chứng nhận trên local/CI; cổng production vẫn là E5) — xem [trạng thái triển khai M03](m03-trang-thai-trien-khai.md) và [phân công M03](m03-phan-cong.md). M04 đã được chủ dự án đánh dấu hoàn thành ngày 11/12/2026.

Milestone lưu trữ, kho tài liệu và nhật ký buổi học: [thiết kế chi tiết M04](m04-thiet-ke-chi-tiet.md) cùng [ADR 0007](../adr/0007-m04-storage-library-journal.md) — **Accepted** 10/12/2026 (chấp nhận toàn bộ Q01–Q12, không dùng máy quét virus). Chủ dự án đánh dấu M04 hoàn thành ngày 11/12/2026; các AT còn thiếu bằng chứng và cổng R2 production chưa chứng nhận — xem [trạng thái triển khai M04](m04-trang-thai-trien-khai.md); từ 11/12/2026 phần nghiệm thu còn lại giao Codex (nhánh `chore/m04-acceptance-final`, [phân công M04 mục 9.4](m04-phan-cong.md#94-chorem04-acceptance-final-đổi-phân-công-11122026)). Chia việc Claude/Codex: [phân công M04](m04-phan-cong.md); nhật ký tiến độ: [Claude](m04-nhat-ky-claude.md). Học phí theo hình thức thu Q14 (thuộc M06): [quy trình vận hành và tác động](hoc-phi-q14-quy-trinh.md).

Thay nhật ký buổi học (11/12/2026): [thiết kế Điểm danh nhập trực tiếp · Nhận xét · Chương trình · Tiến độ](m04-nhan-xet-chuong-trinh-thiet-ke.md) cùng [ADR 0013](../adr/0013-thay-nhat-ky-bang-nhan-xet.md) — **Accepted** 11/12/2026, làm theo 4 đợt; phần nhật ký của thiết kế M04/ADR 0007 hết hiệu lực khi đợt 2 vào `dev`.

Chế độ giảng dạy theo buổi (12/12/2026): [thiết kế chi tiết](che-do-giang-day-thiet-ke.md) cùng [ADR 0014](../adr/0014-che-do-giang-day.md) — **Accepted** 12/12/2026. Một trang `/giaovien/buoi-hoc/[lessonId]` gom điểm danh, giáo án, tài liệu, nhận xét và kết thúc buổi, thay popup chi tiết buổi; [brief giao Codex](che-do-giang-day-brief-codex.md).

Công bố chương trình và nội dung học tập (12/12/2026): [thiết kế chi tiết](m04-cong-bo-chuong-trinh-thiet-ke.md) cùng [ADR 0015](../adr/0015-cong-bo-chuong-trinh-snapshot.md) — **Accepted** 12/12/2026 (D01–D24). Tách bản soạn khỏi bản học viên đọc, công bố ngay hoặc hẹn giờ; thay Q06 của thiết kế trên. Xem [trạng thái triển khai](m04-cong-bo-chuong-trinh-trang-thai.md).

Milestone bài tập, bài nộp và chấm điểm (SRS chương 16–17, AT-024–026): [thiết kế chi tiết M05](m05-thiet-ke-chi-tiet.md), [ADR 0011](../adr/0011-m05-assignments-grading.md) và [phân công M05](m05-phan-cong.md) — **Accepted** 12/12/2026 (chấp nhận toàn bộ Q01–Q15 ở mục 18). Chưa có mã nghiệp vụ; bắt đầu từ nhánh nền `feat/m05-foundation`.

Audit 06 (M05): [trạng thái thực hiện](audit06-trang-thai.md).

Yêu cầu ngoài SRS V1 — realtime (thông báo tức thì qua SSE + PostgreSQL LISTEN/NOTIFY, âm báo giọng Pinky, màn hình tự làm mới, thông báo màn hình máy khi trang đang mở): [thiết kế chi tiết](realtime-thiet-ke-chi-tiet.md) cùng [ADR 0012](../adr/0012-realtime-sse-notifications.md) — **Accepted** 11/12/2026. Không đổi ai nhận thông báo nào; cài đặt âm thanh lưu theo thiết bị.

Yêu cầu ngoài SRS V1 — tích hợp Google Meet giai đoạn 1 (kết nối Google theo workspace, tạo link Meet cho lớp/buổi): [thiết kế chi tiết](google-meet-thiet-ke-chi-tiet.md) cùng [ADR 0008](../adr/0008-google-meet-integration.md) — **Accepted** 10/12/2026 (chấp nhận toàn bộ Q01–Q06). Làm sau khi M04 hoàn thành, trước M05; tính năng sau cờ `integrations.google_meet_enabled`, mặc định tắt. Ngày 10/12/2026 đã code theo quyết định "Làm ngay" của chủ dự án: [trạng thái triển khai](google-meet-trang-thai-trien-khai.md) (chưa spike với Google thật — GM-00).
