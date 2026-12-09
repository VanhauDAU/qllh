# Nhật ký M02 — khóa học, lớp học

## Kế hoạch lát cắt

1. Khóa học: service, API, giao diện giáo viên, kiểm thử.
2. Lớp học: CRUD, kích hoạt, sức chứa, đổi khóa, nhân bản, xóa.
3. Ảnh, ghi chú riêng, link học online; danh sách và chi tiết 11 tab.
4. Vòng đời và completion registry; thống kê và CSV.

Mỗi lát cắt sẽ cập nhật kết quả và phép kiểm tra tại đây.

## Đã thực hiện

- Khóa học: tạo, sửa, tìm theo tên/mã, phân trang cursor, lưu trữ và khôi phục; kiểm tra hạn mức, tên trùng, version, RLS, audit và outbox.
- Lớp học: tạo, danh sách tìm/lọc/sắp xếp, chi tiết, sửa, kích hoạt, đổi sức chứa/khóa, nhân bản, xóa lớp nháp, ghi chú riêng và link mã hóa. Ảnh lớp còn chờ pipeline worker (mục Yêu cầu).
- Đã chuẩn bị bộ sinh CSV UTF-8 BOM/CRLF, escape công thức và unit test; chưa nối endpoint vì thiếu sự kiện audit theo hợp đồng.
- Vòng đời: preview, kết thúc, mở lại, lưu trữ, khôi phục; effect `m02.membership-snapshot`; thống kê lớp và danh sách học viên đọc.
- Giao diện giáo viên: menu, khóa học, lớp học và chi tiết 11 tab, trong đó tab Tuyển sinh dùng điểm ghép `ClassAdmissionTab`.
- Kiểm thử đã chạy: `pnpm lint` PASS; `pnpm typecheck` PASS; `pnpm test` PASS (38 bài); `pnpm build` PASS; `pnpm test:integration` riêng classrooms PASS (7 bài, có race giảm sức chứa/giữ chỗ, RLS hai workspace, snapshot/mở lại); E2E `BETTER_AUTH_URL=http://localhost:3100 E2E_PORT=3100 pnpm test:e2e tests/e2e/m02-classrooms.spec.ts` PASS desktop/mobile (2 bài, gồm tạo khóa/lớp, 11 tab, kích hoạt/kết thúc/lưu trữ/khôi phục). `pnpm exec prettier --check` trên mọi file của nhánh PASS. `pnpm format:check` toàn repo FAIL chỉ vì `m02-giao-viec-classrooms.md` do chủ dự án cung cấp là file untracked, ngoài quyền sở hữu của nhánh; giữ nguyên file đó.

## Chưa làm

- Xóa khóa học, ảnh lớp và xuất CSV học viên đang chờ tên sự kiện/điểm xử lý nền theo mục Yêu cầu.
- UI cần tiếp tục kiểm tra luồng thao tác thực tế và kiểm thử responsive/a11y.

## Yêu cầu

- Cần bổ sung `M02_EVENTS.courseDeleted` vào file nền `backend/services/src/m02/shared/events.ts` để xóa khóa học vẫn có audit và outbox đúng tên sự kiện. Không sửa file nền tại nhánh này.
- Cần mã lỗi `COURSE_NOT_FOUND`, `CLASS_NOT_FOUND`, `INVALID_CURSOR` trong `m02ErrorCodes` và i18n nền để trả lỗi chính xác. Trong lúc chờ, các đường mới dùng mã lỗi M01 `NOT_FOUND` hoặc mã M02 gần nhất.
- Pipeline ảnh `CLASS_IMAGE` cần worker nhận sự kiện xử lý media và tên sự kiện M02 cho upload/gắn ảnh. `backend/src/index.ts` thuộc phần admissions, `m02/shared/events.ts` thuộc nền. Đề nghị Claude bổ sung điểm xử lý worker hoặc thống nhất tên sự kiện trước khi nối upload ảnh lớp.
- Cần tên `M02_EVENTS.classStudentsExported` cho audit xuất CSV theo yêu cầu thiết kế. Không dùng tên sự kiện viết rời.
