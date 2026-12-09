# Nhật ký Codex — M03 Học viên

## Đã làm

- Service/API/UI STUDENT: danh sách một dòng/người, tìm/lọc/thống kê, hồ sơ 8 tab, ghi chú riêng, nhãn, bulk, CSV, nhập email CSV qua lời mời M02.
- Membership: tạm nghỉ/giữ hoặc trả chỗ/quay lại/thôi học dưới `withCapacityLock`; yêu cầu học viên trong `memberTransaction` và xét duyệt giáo viên; preview/apply sửa lịch sử có lý do, `expectedVersion`, tác động roster/attendance.
- UI ba locale, metadata trang mới, mobile 390 px; mục Yêu cầu trong chi tiết lớp học viên; menu Học viên.
- Kiểm tra: lint, typecheck, format:check, unit, build, integration `m03-students.test.ts`, E2E/a11y desktop + mobile cổng 3100 đã PASS. Không chạy worker.

- 10/12/2026: tạo worktree `feat/m03-students` từ `origin/dev` sau merge nền M03 (#35); sao chép hai `.env` local.
- Đọc lại `m02_guard_immutable`: cột `voidedAt`/`voidReason` từ `NULL` có thể đặt một lần, lần sau bị chặn. Nền hiện có đủ cho lệnh sửa lịch sử; nhận định ban đầu đã được sửa.

## Quyết định nhỏ

- `history/apply` tính lại tác động trong `withCapacityLock`, kiểm tra `expectedVersion` và vô hiệu bản cũ bằng cập nhật hai cột được cấp quyền.

## Yêu cầu

- Chưa có yêu cầu đổi nền. Trigger nền cho phép đặt `voidedAt`/`voidReason` từ `NULL` một lần; service dùng hàm riêng `voidPreviousChange` cùng điều kiện `voidedAt: null` và trigger chặn lần sau.

## Chỗ lệch thiết kế và phần phụ thuộc nhánh khác

- Tab Điểm danh và Bài tập/kết quả để “Sắp có” theo phân công; học phí chỉ hiển thị snapshot, chưa có sổ cái. Thông báo email/web của sự kiện M03 do nhánh worker xử lý. Không làm lịch học, báo vắng hay điểm danh.
- Luồng yêu cầu của học viên dùng `requestedStart` dạng ngày và xét duyệt theo ngày lớp; không có job tự kích hoạt lại membership.

## Điểm danh và báo vắng (feat/m03-attendance)

- Đã thêm service/API ghi roster và toàn bộ điểm danh theo version cấp buổi, nháp, sửa/vô hiệu, ma trận, CSV; báo vắng, đối soát và hai registry hook/effect. UI thay stub lớp/học viên, thêm màn điểm danh buổi và việc cần làm giáo viên.

### Yêu cầu

- Claude thêm nút **Điểm danh** trong hộp chi tiết buổi của `frontend/src/features/m03/schedule/lesson-detail-dialog.tsx`, trỏ tới `/giaovien/diem-danh/{lessonId}`. File lịch dạy do Claude sở hữu nên nhánh này không sửa.

- **Yêu cầu nền gấp:** trigger `m03_check_links` trong migration `202612110001_m03_foundation` đang chạy dưới RLS của ngữ cảnh `MEMBER`. Khi học viên tạo `AbsenceRequest`, truy vấn kiểm tra `Lesson JOIN Membership` trong trigger không thấy `Lesson`, nên luôn báo `M03_LINK_MISMATCH AbsenceRequest.membership` dù cặp lớp/membership hợp lệ. Cần sửa bằng hàm kiểm tra liên kết `SECURITY DEFINER` với `search_path` cố định (hoặc phương án RLS tương đương), kèm integration test gửi báo vắng qua `memberTransaction`; không mở quyền đọc trực tiếp `Lesson` cho học viên. Đây là phần nền do Claude sở hữu, nhánh này không sửa schema/migration.

### Kiểm tra và phần còn mở (10/12/2026)

- `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm build` qua; E2E/a11y M03 giáo viên và học viên trên cổng 3200 ở desktop/390 px, vi/Sáng và zh-CN/Tối qua. Ảnh trong `tests/e2e/screenshots/m03-attendance/`.
- PostgreSQL race 15.2 mục 4 (hai save cùng version) và mục 6 (hủy đồng thời save) qua. Mục 5 (hai báo vắng cùng buổi) đang thất bại vì trigger nền `m03_check_links` không thấy `Lesson` dưới RLS `MEMBER`; đã ghi yêu cầu sửa nền ở trên. `pnpm test:integration tests/integration/m03-attendance.test.ts`: 2 qua, 1 thất bại do blocker này.
- Chưa nghiệm thu đầy đủ ATTENDANCE-001–057: chưa có ghi chú điểm danh nội bộ, rút đối soát, xử lý đối soát gắn chặt với lệnh sửa điểm danh, thống kê toàn workspace nâng cao, kiểm thử luồng học viên gửi báo vắng thực tế sau khi trigger nền được sửa. Giữ PR ở trạng thái nháp cho tới khi bổ sung đủ và chạy lại test.
- Sau merge `origin/dev` (worker và UI chung): lint, typecheck, format:check, unit, build qua. `pnpm test:integration` toàn repo: 121/123 bài qua; hai bài lỗi là race báo vắng do trigger nền nêu trên và `foundation.test.ts` chờ Mailpit/worker quá 45 giây trong môi trường hiện tại. E2E/a11y 4 bài M03 đã qua trước merge; cần chạy lại sau khi fix nền.

### Sửa lỗi và nâng cấp UI điểm danh (fix/m03-attendance-ux, 10/12/2026)

- **Đã sửa yêu cầu nền gấp:** migration `202612110401_m03_member_link_check` tách phép kiểm tra cặp buổi/membership của `m03_check_links` ra hàm `m03_lesson_member_linked` (`SECURITY DEFINER`, `search_path` cố định, chỉ trả boolean). Học viên gửi báo vắng qua `memberTransaction` không còn bị `M03_LINK_MISMATCH`; race 15.2 mục 5 qua.
- Trang Điểm danh giáo viên giữ cả buổi đã điểm danh trong 30 ngày (nút “Cập nhật”, số có mặt/tổng), tab Buổi học/Báo vắng/Đối soát, chip lọc trạng thái, nhóm theo ngày. Màn điểm danh buổi: tóm tắt 4 trạng thái + thanh chuyên cần, dòng học viên gọn với bộ chọn một chạm, phím tắt 1–4 và ↑/↓, nhóm “Không tính trong buổi này” thu gọn, thanh lưu dính đáy, hộp xác nhận khi cập nhật bản đã lưu.
- E2E: học viên gửi báo vắng thật; giáo viên lưu xong buổi vẫn hiện với nút “Cập nhật”.
