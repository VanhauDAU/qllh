# Hướng dẫn cho AI và người triển khai

## Phạm vi hiện tại

Khung và M01 nền tảng danh tính/workspace đã hoàn thành ngày 09/12/2026 theo ADR 0003 ([trạng thái M01](02-tong-quan/m01-trang-thai-trien-khai.md)). M02 khóa học/lớp/tuyển sinh đã hoàn thành ngày 10/12/2026 theo ADR 0004 ([trạng thái M02](02-tong-quan/m02-trang-thai-trien-khai.md)). M03 học viên/lịch học/điểm danh/báo vắng (SRS nhóm 10–12, AT-014–018) đã hoàn thành ngày 10/12/2026 theo ADR 0006 ([trạng thái M03](02-tong-quan/m03-trang-thai-trien-khai.md)); sửa hoặc mở rộng M03 phải giữ đúng [thiết kế chi tiết M03](02-tong-quan/m03-thiet-ke-chi-tiet.md) và các quyết định Q01–Q13 ở mục 18. Cả ba milestone mới được chứng nhận trên local/CI; cổng production vẫn là E5. M04 (lưu trữ tệp, kho tài liệu, nhật ký buổi học; SRS nhóm 13–15, AT-019–023) được chủ dự án đánh dấu hoàn thành ngày 11/12/2026; các AT còn thiếu bằng chứng ghi tại trạng thái triển khai: [thiết kế chi tiết M04](02-tong-quan/m04-thiet-ke-chi-tiet.md), [ADR 0007](adr/0007-m04-storage-library-journal.md) và [phân công M04](02-tong-quan/m04-phan-cong.md) đã được duyệt ngày 10/12/2026, triển khai đúng các quyết định Q01–Q12 ở mục 18. Không dùng máy quét virus; không tự thêm dependency (Tiptap đã gỡ cùng nhật ký theo ADR 0013). Tích hợp Google Meet giai đoạn 1 (kết nối Google theo workspace, tài khoản có thể khác tài khoản đăng nhập; tạo link Meet cho lớp/buổi) là yêu cầu ngoài SRS V1, đã được duyệt ngày 10/12/2026: [thiết kế](02-tong-quan/google-meet-thiet-ke-chi-tiet.md), [ADR 0008](adr/0008-google-meet-integration.md), quyết định Q01–Q06 ở mục 15. Chủ dự án quyết định code ngay (10/12/2026) trước khi M04 được đánh dấu hoàn thành; mã nằm ở `backend/services/src/integrations/google`, trạng thái và các điểm khác thiết kế ở [trạng thái triển khai Google Meet](02-tong-quan/google-meet-trang-thai-trien-khai.md). Token Google không bao giờ vào log/audit/outbox/DTO; test gọi server Google giả (`configureGoogleEndpointsForTest`), không gọi Google thật. Ghi hình, Drive và YouTube (giai đoạn 2) cần thiết kế/ADR riêng. Realtime (ADR 0012, duyệt 11/12/2026, ngoài SRS V1): thông báo web được đẩy tức thì qua SSE `GET /api/realtime` từ trigger `pg_notify` trên `Notification`; tín hiệu chỉ có định danh, nội dung luôn tải qua API đã kiểm quyền; âm báo giọng Pinky, cài đặt âm thanh theo thiết bị — xem [thiết kế realtime](02-tong-quan/realtime-thiet-ke-chi-tiet.md). Loại thông báo mới phải thêm vào `frontend/src/features/realtime/catalog.ts`. Nhật ký buổi học được thay bằng Điểm danh nhập trực tiếp · Nhận xét · Chương trình · Tiến độ theo [ADR 0013](adr/0013-thay-nhat-ky-bang-nhan-xet.md) và [thiết kế](02-tong-quan/m04-nhan-xet-chuong-trinh-thiet-ke.md) (duyệt 11/12/2026); sửa điểm danh vẫn giữ quy tắc M03 (lưu đầu đủ roster, sửa phải có lý do). Công bố chương trình theo [ADR 0015](adr/0015-cong-bo-chuong-trinh-snapshot.md) và [thiết kế](02-tong-quan/m04-cong-bo-chuong-trinh-thiet-ke.md) (duyệt 12/12/2026, D01–D24): giáo án và tổng quan lớp chỉ là bản soạn, học viên đọc bản chốt đã công bố; các bước dạy và ghi chú riêng luôn nội bộ; worker chỉ mở bản đã chốt. M05 bài tập/bài nộp/chấm điểm (SRS chương 16–17, AT-024–026) đã được duyệt ngày 12/12/2026: [thiết kế](02-tong-quan/m05-thiet-ke-chi-tiet.md), [ADR 0011](adr/0011-m05-assignments-grading.md), [phân công](02-tong-quan/m05-phan-cong.md), quyết định Q01–Q15 ở mục 18. Học phí theo Q14 thuộc M06, chỉ có [phân tích quy trình](02-tong-quan/hoc-phi-q14-quy-trinh.md). Không tự thêm nghiệp vụ ngoài thiết kế đã duyệt, học phí đầy đủ, chuyển lớp, tài khoản demo hoặc thanh toán khi thiết kế/ADR của milestone đó (M06 trở đi) chưa được chủ dự án phê duyệt. Màn hình mẫu còn lại phải ghi rõ là bản xem trước. Thương hiệu “Lớp nhỏ” chỉ là tên làm việc, chưa phải tên chính thức.

## Ranh giới mã nguồn

- `frontend/src`: routes, components và server adapters mỏng.
- `frontend/src/app/(portals)`: route của ba cổng; `frontend/src/features/portals`: UI và đường dẫn dùng chung.
- `frontend/ui`: primitives từ Base UI, kiểu shadcn Nova, CSS tokens.
- `frontend/i18n`: từ điển locale.
- `backend/src`: adapter auth, worker và các module nghiệp vụ tương lai.
- `backend/src/portals`: adapter truy cập theo vai trò; service M01 vẫn nằm theo miền nghiệp vụ tại `backend/services/src/m01`.
- `backend/domain`: shared contracts an toàn để import vào browser.
- `backend/database`, `backend/services`: server-only. Không import trực tiếp vào client component.
- Env chỉ ở hai thư mục frontend/backend; `.env.example` là mẫu để commit, `.env` không commit. Compose dùng `--env-file`, không đặt `.env` tại root.

## Khi phát triển tiếp

Đọc nhóm docs liên quan và ADR. Triển khai nghiệp vụ chỉ khi người dùng yêu cầu. Chỉ tách API server khi có quyết định mới. Dùng transaction cho thay đổi cần đồng nhất; không tin workspace ID do client gửi. UI phải có Việt/Anh/Trung giản thể, cả hai theme và kiểm tra mobile.

## Quy tắc lưu trữ bắt buộc

Đọc và tuân thủ toàn bộ [Quy tắc lưu trữ V1](01-phan-tich/quy-tac-luu-tru-v1.md) trước khi sửa các phần tệp/media, upload, tài liệu, bài tập/bài nộp, quota, phân quyền tệp, CDN hoặc backup. Các bảng giới hạn trong đó là nguồn quyết định của dự án; không thay bằng mặc định thư viện hoặc chỉ kiểm tra ở frontend.

R2 Standard lưu tệp thật, PostgreSQL lưu metadata/quyền/phiên bản; tách bucket public/private. Tệp mặc định riêng tư, kiểm tra extension/MIME/chữ ký/nội dung/dung lượng và quét mã độc trước truy cập; quota khởi điểm 5 GB/không gian kiểm tra tại backend. Signed URL 1–5 phút, quyền theo workspace/lớp/trạng thái học/từng bài. Luôn áp dụng giới hạn thấp hơn giữa loại tệp và chức năng, giữ đúng quy tắc phiên bản/bài nộp và sao lưu độc lập.

Không dùng ClamAV ở mọi môi trường (`VIRUS_SCANNER=none`; [ADR 0005](adr/0005-production-deploy-r2-no-scanner.md), quyết định 10/12/2026 ở [ADR 0007](adr/0007-m04-storage-library-journal.md)); upload tài liệu M04 dựa vào kiểm tra định dạng/chữ ký/cấu trúc, chặn macro và phục vụ tệp trong sandbox. ClamAV local chỉ là profile tùy chọn `scanner` trong `compose.yaml`. RustFS hiện tại chỉ là hạ tầng local/test. [ADR 0002](adr/0002-storage-policy-v1.md) thay thế lựa chọn lưu trữ cũ. M01/M02 có pipeline hẹp cho avatar/ảnh hỗ trợ/ảnh lớp; M04 mở kho tài liệu theo thiết kế M04. Không coi pipeline local là chứng nhận R2 production.

## Xác minh

Lint, typecheck, unit, production build. Với thay đổi hạ tầng chạy thêm integration và Docker smoke test. Với thay đổi UI chạy E2E/a11y; không báo đã chạy khi chưa chạy. Không dùng dữ liệu thật để kiểm thử.
