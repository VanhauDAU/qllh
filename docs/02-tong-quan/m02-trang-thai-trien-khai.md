# M02 — Trạng thái triển khai

Trạng thái: **Đang nghiệm thu — chờ chủ dự án xác nhận** (09/12/2026). Mã nghiệp vụ M02 đã vào `dev` qua PR #8–#12 (commit `6a748b1`). M02 chỉ được ghi “đã hoàn thành” khi chủ dự án chốt các mục ở phần “Còn mở trước khi đóng M02”.

Thiết kế: [thiết kế chi tiết M02](m02-thiet-ke-chi-tiet.md), [ADR 0004](../adr/0004-m02-admissions-capacity.md). Chi tiết từng phần: [nhật ký khóa học/lớp học](m02-nhat-ky-classrooms.md), [nhật ký tuyển sinh/lời mời](m02-nhat-ky-admissions.md), [phân công](m02-phan-cong.md).

Giống M01, đây là chứng nhận trên hạ tầng local/CI, không phải production-ready: cổng production vẫn là E5 và `M01-A06`.

## Đã triển khai

- **Nền (M02-00, M02-01):** schema + migration `202612100001_m02_foundation`, `202612100301_m02_admissions_lookups`, `202612100401_m02_class_planned_schedule`; coordinator sức chứa `withCapacityLock`, bộ đếm mã, registry hiệu ứng hoàn thành, mã lỗi/sự kiện M02, ngữ cảnh RLS `PUBLIC_ADMISSION`/`APPLICANT`/`INVITATION_ACCEPT`.
- **Khóa học và lớp học (M02-02, M02-07):** tạo/sửa/lưu trữ/khôi phục/xóa khóa; lớp tạo bằng popup 4 bước, kích hoạt, sức chứa, đổi khóa, nhân bản, xóa nháp, ghi chú riêng, link học mã hóa, ảnh lớp (STORAGE V1, ảnh bìa mặc định khi chưa có ảnh); danh sách thẻ/bảng, tìm/lọc/sắp xếp; chi tiết lớp 11 tab (mở Tổng quan, Tuyển sinh, Học viên, Cài đặt lớp; các tab M03+ ghi “Sắp có”); vòng đời kết thúc/mở lại/lưu trữ/khôi phục + hiệu ứng `m02.membership-snapshot`; thống kê lớp; xuất CSV học viên.
- **Tuyển sinh (M02-03, M02-04):** cài đặt tuyển + phiên bản form, trang công khai `/{slug}/lop/{mã lớp}`, gửi/xác minh/xem/sửa/rút đơn (honeypot, rate limit HMAC), xét duyệt/từ chối/chờ/khôi phục/hàng loạt ≤50, đổi thứ tự danh sách chờ có lý do, xuất CSV đơn.
- **Màn Tuyển sinh giai đoạn 3 (ADMISSION-041, ADMISSION-045):** 7 tab, Tổng quan đếm đơn duy nhất và Lịch sử xử lý theo workspace với DTO whitelist; nhánh `feat/m02-admissions-overview-history`, PR #18.
- **Lời mời và học viên (M02-04, M02-05):** phát hành từ ba nguồn ≤20, gửi lại/thu hồi/phát hành lại, giữ chỗ 48 giờ; tạo tài khoản Student một bước từ lời mời; “Vào lớp” một chạm; giáo viên thêm thẳng học viên đã có (8.7b); nhận lời idempotent tạo WorkspaceStudent/Membership/Receivable/ConsentRecord; guard tuổi (Q06); trang “Lớp của tôi” của học viên.
- **Worker và thông báo (M02-06):** email ba locale (token HMAC tất định, không lưu mã thô), sweeper mỗi phút (hết hạn, nhắc trước 12 giờ, dọn đơn chưa xác minh 7 ngày), worker ảnh lớp `m02-class-image`, email/thông báo khi lớp kết thúc cho người bị thu hồi lời mời/hủy đơn, job `m02-daily` (nhắc đơn > 48 giờ, chờ > 30 ngày, đối soát usage), chuông thông báo cho giáo viên/học viên.
- **Học viên khi lớp kết thúc (mục 8.8, giai đoạn 3):** membership chuyển `COMPLETED` ở lần kết thúc hiện tại nhận thông báo `class_completed` và email theo locale hồ sơ; dedupe theo outbox/user và `EmailDelivery`, mở lại rồi kết thúc lần hai vẫn nhận thông báo mới.
- **A11y/mobile khóa học và lớp học (giai đoạn 3):** rà danh sách, chi tiết, dạng bảng/thẻ, dialog tạo/sửa/xóa/kết thúc và các tab đang mở trên desktop/mobile 390 px, vi/en/zh-CN và Sáng/Tối/Theo thiết bị; sửa focus, vùng chạm, tương phản và cấu trúc ngữ nghĩa, gồm hai component dùng chung được chủ dự án cho phép.
- **Đối soát usage hằng ngày:** quét mọi workspace có `WorkspaceUsage` (policy `workspace_usage_system_scan`, migration `202612100501`); đếm lại `studentCount` (người từ membership + hold) và `courseCount`/`classCount` (`classroomUsageCounts`) dưới khóa coordinator, lệch thì **tự ghi số đúng**, tăng `version`, ghi audit `m02.usage.reconciled` (trước/sau) và log `M02 workspace usage drift corrected`.

## Bằng chứng nghiệm thu

| Mã              | Bằng chứng                                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| AT-009          | `tests/integration/m02-classrooms-acceptance*.test.ts`                                                                                    |
| AT-010–AT-013   | `tests/integration/m02-admissions.test.ts`, `tests/integration/m02-admissions-acceptance.test.ts`; E2E `tests/e2e/m02-admissions.spec.ts` |
| AT-004 (M02)    | Integration hai nhánh; E2E `tests/e2e/m02-classrooms-acceptance.spec.ts` (lớp và khóa học của giáo viên khác → 404 không payload)         |
| AT-005, AT-035  | `tests/integration/m02-admissions-acceptance.test.ts`                                                                                     |
| AT-036          | Integration hai nhánh (HTML giữ như dữ liệu, CSV injection được escape); E2E màn khóa/lớp                                                 |
| A11y/mobile M02 | `tests/e2e/m02-classrooms-a11y.spec.ts` (desktop/mobile 390 px, ba locale, ba theme); CI đầy đủ PASS sau PR #25                           |

Ngày 09/12/2026 (nhánh `chore/m02-closeout` trên `dev` `6a748b1`): xem mục “Kiểm thử lần đóng” bên dưới.

## Còn mở trước khi đóng M02

### Quyết định của chủ dự án (09/12/2026)

- **Y1 — giữ đúng `studentCount`:** chọn (b) — job đối soát hằng ngày tự ghi lại số đúng. Đã làm (nhánh `feat/m02-usage-reconcile-autofix`). Số hiển thị có thể lệch tối đa đến lần chạy kế tiếp; hạn mức vẫn kiểm tra bằng số đếm trực tiếp.
- **Phạm vi quét đối soát:** mở rộng cho mọi workspace bằng policy SELECT chỉ-đọc cho SYSTEM không gắn workspace. Đã làm cùng nhánh trên.
- **Audit lớp cũ thiếu `courseId`:** để sau. Hiện chỉ có dữ liệu thử nghiệm; chỉ viết migration bổ sung dữ liệu khi gặp trường hợp thật (service vẫn chặn xóa khóa cùng workspace một cách thận trọng).

### Chưa kiểm thử

- Worker thật khởi động với lịch `m02-daily` (mới thử `boss.schedule` riêng).
- R2 Standard và Gmail bằng khóa thật; `S3_PUBLIC_ENDPOINT` trên web Docker.
- E2E `account-recovery.spec.ts` chập chờn (axe thấy tương phản thấp khi toast rate limit hiện), chạy lại thì đạt.

## Không thuộc M02

- Q13 “Lưu và tạo lịch học” (sinh buổi học khi tạo lớp) — M03.
- Điểm danh, tài liệu, nhật ký, bài tập, điểm, học phí đầy đủ — M03–M06.
- Production: R2/SMTP/scanner/backup provider thật, dữ liệu thật của học viên chưa thành niên (E5).
