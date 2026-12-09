# Nhật ký M02 — khóa học, lớp học

## Kế hoạch lát cắt

1. Khóa học: service, API, giao diện giáo viên, kiểm thử.
2. Lớp học: CRUD, kích hoạt, sức chứa, đổi khóa, nhân bản, xóa.
3. Ảnh, ghi chú riêng, link học online; danh sách và chi tiết 11 tab.
4. Vòng đời và completion registry; thống kê và CSV.

Mỗi lát cắt sẽ cập nhật kết quả và phép kiểm tra tại đây.

## Đã thực hiện

- Khóa học: tạo, sửa, tìm theo tên/mã, phân trang cursor, lưu trữ, khôi phục và xóa; kiểm tra hạn mức, tên trùng, version, RLS, audit và outbox. Xóa kiểm tra lịch sử `classCreated`/`classCloned` để không xóa khóa đã từng có lớp nháp rồi bị xóa.
- Lớp học: tạo, danh sách tìm/lọc/sắp xếp, chi tiết, sửa, kích hoạt, đổi sức chứa/khóa, nhân bản, xóa lớp nháp, ghi chú riêng và link mã hóa.
- Ảnh lớp: upload có signed URL vào private quarantine, giới hạn 5 MB thập phân, allowlist extension/MIME, quota backend, quét ClamAV theo công tắc, kiểm tra chữ ký ảnh, chuyển WebP bỏ metadata, chỉ gắn khi READY; service export `processClassImageAsset`. Outbox dùng đúng payload đã thống nhất. Worker được Claude nối ở bước hợp nhất.
- CSV học viên: UTF-8 BOM/CRLF, escape công thức, endpoint tải và audit/outbox `classStudentsExported`.
- Vòng đời: preview, kết thúc, mở lại, lưu trữ, khôi phục; effect `m02.membership-snapshot`; thống kê lớp và danh sách học viên đọc.
- Giao diện giáo viên: menu, khóa học, lớp học và chi tiết 11 tab, trong đó tab Tuyển sinh dùng điểm ghép `ClassAdmissionTab`.
- Sau rebase `680935f`: `pnpm lint`, `pnpm typecheck`, `pnpm test` (38 bài), `pnpm build` PASS; integration classrooms (14 bài) PASS, gồm xóa khóa, CSV, ảnh READY/ảnh giả/thay ảnh/quota và race quota. E2E desktop/mobile (2 bài) PASS, gồm xóa khóa, tải CSV và upload ảnh. Prettier check trên toàn bộ file nhánh PASS. `pnpm format:check` toàn repo FAIL chỉ vì `m02-giao-viec-classrooms.md` được cung cấp sẵn, untracked, ngoài quyền sửa của nhánh.

## Chưa làm

- Worker `m02.class.image_uploaded` chưa nối trong nhánh này; Claude sẽ nối ở `feat/m02-acceptance` theo hợp đồng đã thống nhất.
- Quota mặc định trong schema M01 là 5 GiB (F-02); đường ảnh lớp áp trần 5 GB thập phân khi limit còn ở giá trị mặc định/chưa chỉnh, giữ limit đã được Admin cấu hình.
- CORS RustFS local đã được cấu hình cho cả origin cổng 3000 và 3100 để kiểm tra upload trình duyệt; cấu hình này chỉ ở hạ tầng local, không commit env.
- Audit lớp tạo trước commit này không có `courseId` trong `after`. Nếu lớp đó đã bị xóa, service chặn xóa mọi khóa cùng workspace một cách thận trọng để không vi phạm điều kiện “chưa từng có lớp”; cần migration/backfill nếu gặp trường hợp thật.

## Yêu cầu

- Các sự kiện `courseDeleted`, `classStudentsExported`, `classImageUploaded` và mã lỗi `CLASS_NOT_FOUND`, `COURSE_NOT_FOUND`, `INVALID_CURSOR` đã được nền `680935f` bổ sung; nhánh này đã rebase và sử dụng.
- Claude nối worker xử lý `m02.class.image_uploaded` ở `feat/m02-acceptance` với payload `{ assetId, ownerUserId, ownerRole: "TEACHER", workspaceId, classId }`, gọi `processClassImageAsset(assetId, owner)`.
