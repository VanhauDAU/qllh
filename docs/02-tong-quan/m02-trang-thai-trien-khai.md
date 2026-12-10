# M02 — Trạng thái triển khai

Trạng thái: **Đã hoàn thành** (10/12/2026, chủ dự án xác nhận bằng việc merge PR #27). Mã nghiệp vụ M02 vào `dev` qua PR #8–#12 (commit `6a748b1`); giai đoạn 3 qua PR #18, #20, #24; lần đóng qua PR #27 và trang Tuyển sinh gộp một nơi qua PR #28 (`8053a7b`).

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

- **Mở rộng sau khi đóng (10/12/2026, chủ dự án duyệt Q14–Q16):** trang tạo lớp `/giaovien/lop-hoc/moi` 6 bước (Nguồn → Thông tin chung → Lịch học → Học phí → Học viên → Xem lại, chỉ nút “Tạo và mở lớp”); lịch học nhập giờ bắt đầu + thời lượng, giờ riêng từng thứ, không còn ô ngày kết thúc, tổng số buổi để trống là lớp chạy liên tục (sinh trước 8 tuần, job M03 hằng ngày sinh tiếp); 5 hình thức học phí với chính sách thu đầy đủ (`feePolicy`) và lựa chọn cách đóng của từng học viên (`feeChoice`) chụp lên lời mời/khoản phải thu; “Sức chứa” đổi thành “Số học viên tối đa”. Migration `202612130001_m02_tuition_policy`; quy tắc ở mục 8.10 và Q15/Q16 của thiết kế.

- **Cấp tài khoản học viên và duyệt là vào lớp (10/12/2026, Q17/Q18, ADR 0009):** giáo viên nhập email → tài khoản Student với mật khẩu tạm mã hóa (`StudentCredentialIssue`, hạn 7 ngày) và vào lớp ngay; email riêng, xuất CSV, phiếu in, cấp lại; lần đăng nhập đầu bắt buộc đổi mật khẩu ở `/hocvien/bat-dau`; duyệt đơn (lẻ và hàng loạt) ghi danh ngay. Migration `202612150001_m02_student_credentials`.

## Bằng chứng nghiệm thu

| Mã              | Bằng chứng                                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| AT-009          | `tests/integration/m02-classrooms-acceptance*.test.ts`                                                                                    |
| AT-010–AT-013   | `tests/integration/m02-admissions.test.ts`, `tests/integration/m02-admissions-acceptance.test.ts`; E2E `tests/e2e/m02-admissions.spec.ts` |
| AT-004 (M02)    | Integration hai nhánh; E2E `tests/e2e/m02-classrooms-acceptance.spec.ts` (lớp và khóa học của giáo viên khác → 404 không payload)         |
| AT-005, AT-035  | `tests/integration/m02-admissions-acceptance.test.ts`                                                                                     |
| AT-036          | Integration hai nhánh (HTML giữ như dữ liệu, CSV injection được escape); E2E màn khóa/lớp                                                 |
| A11y/mobile M02 | `tests/e2e/m02-classrooms-a11y.spec.ts` (desktop/mobile 390 px, ba locale, ba theme); CI đầy đủ PASS sau PR #25                           |

Kiểm thử lần đóng (10/12/2026): xem mục “Kiểm thử bổ sung lần đóng” bên dưới.

## Quyết định và kiểm thử lần đóng

### Quyết định của chủ dự án (09/12/2026)

- **Y1 — giữ đúng `studentCount`:** chọn (b) — job đối soát hằng ngày tự ghi lại số đúng. Đã làm (nhánh `feat/m02-usage-reconcile-autofix`). Số hiển thị có thể lệch tối đa đến lần chạy kế tiếp; hạn mức vẫn kiểm tra bằng số đếm trực tiếp.
- **Phạm vi quét đối soát:** mở rộng cho mọi workspace bằng policy SELECT chỉ-đọc cho SYSTEM không gắn workspace. Đã làm cùng nhánh trên.
- **Audit lớp cũ thiếu `courseId`:** để sau. Hiện chỉ có dữ liệu thử nghiệm; chỉ viết migration bổ sung dữ liệu khi gặp trường hợp thật (service vẫn chặn xóa khóa cùng workspace một cách thận trọng).

### Kiểm thử bổ sung lần đóng (10/12/2026, nhánh `chore/m02-close` trên `dev` `7ef7563`)

- **Worker thật với lịch `m02-daily`: đạt.** Worker Docker `qllh-worker-1` đã đăng ký lịch trong `pgboss.schedule` (`30 6 * * *`, `Asia/Ho_Chi_Minh`). Đẩy tay một job vào hàng đợi `m02-daily`: worker xử lý xong (`completed`), log `M02 daily jobs completed` với 8 workspace được đối soát và 1 chỗ lệch `studentCount` được tự sửa (log `M02 workspace usage drift corrected`).
- **E2E `account-recovery.spec.ts` chập chờn: đã sửa gốc.** Không phải lỗi test: toast lỗi `richColors` của Sonner ở theme Sáng chỉ đạt 4,34:1 (cảnh báo 3,07:1, thành công 4,29:1, thông tin 4,35:1). Test trước đây đạt/trượt tùy việc axe chạy khi toast còn mờ dần. Đã làm đậm màu chữ bốn loại toast ở theme Sáng trong `frontend/ui/src/styles/theme.css` (5,7–6,1:1; theme Tối của Sonner vốn đạt), tắt hiệu ứng trước khi toast hiện trong test và thêm ca toast giới hạn tần suất ở Sáng/Tối. Trên bản cũ test trượt 8/8; trên bản mới đạt 24/24 (lặp 3 lần, desktop + mobile).

### Chưa kiểm thử (ngoài local, không chặn đóng M02)

- R2 Standard và Gmail bằng khóa thật; `S3_PUBLIC_ENDPOINT` trên web Docker — kiểm ở staging/production cùng cổng E5.

## Không thuộc M02

- Q13 “Lưu và tạo lịch học” (sinh buổi học khi tạo lớp) — M03.
- Điểm danh, tài liệu, nhật ký, bài tập, điểm, học phí đầy đủ — M03–M06.
- Production: R2/SMTP/scanner/backup provider thật, dữ liệu thật của học viên chưa thành niên (E5).
