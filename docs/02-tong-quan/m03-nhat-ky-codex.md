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
