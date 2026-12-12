# M05 — Nhật ký phía Claude

Ghi việc đã xong, quyết định nhỏ và trả lời mục "Yêu cầu" của Codex (xem
[phân công](m05-phan-cong.md) mục 7). Mới nhất ở trên.

## 12/12/2026 — Nền (`feat/m05-foundation`, M05-00, M05-01)

**Đã xong:**

- **Database:** hai migration `202612230001_m05_enums`, `202612230002_m05_foundation`
  (chỉ thêm, `@rollback safe`): 14 bảng, RLS, trigger bất biến/trạng thái/liên kết,
  projection và hàm ghi cho học viên, hàm giao bài khi vào lớp, hàm tín hiệu.
- **Domain:** `m05.ts` (enum, giới hạn, cấu hình, mã lỗi, sự kiện), `m05-deadline.ts`,
  `m05-grade.ts`; `classAllows("assignments" | "grading")`; series mã `BT`, `BN`.
- **Service dùng chung** `services/src/m05/shared/**`: xem hợp đồng ở phân công mục 4.
- **Tải tệp (F-05):** pipeline M04 chạy được dưới phiên học viên cho `SUBMISSION_FILE`,
  thêm `GRADE_FILE` cho giáo viên. Quota tính vào nhóm "Bài nộp" (F-06).
- **Vào lớp (F-01):** `registerMembershipHook`, gọi ở nhận lời mời/cấp tài khoản, quay
  lại sau tạm nghỉ, mở lại lớp.
- **Realtime (F-08), bản dịch, cấu hình Admin, chỗ cắm giao diện (F-07).**
- **Test:** `tests/unit/m05.test.ts`, `tests/integration/m05-foundation.test.ts`,
  fixture `tests/support/m05-fixtures.ts`.

**Khác thiết kế ban đầu (đã sửa vào thiết kế/phân công):**

- `Assignment` có thêm `draftMembershipIds` (học viên đã chọn khi soạn bài riêng; công bố
  mới tạo đối tượng giao) và `searchText` (tìm không dấu).
- `ResubmitRequest` không có `fulfilledAttemptId`: lần nộp trả lời trỏ ngược bằng
  `SubmissionAttempt.resubmitRequestId`, tránh hai con trỏ lệch nhau.
- Quyền mở tệp của học viên nằm ở hàm riêng `m05_member_can_read_file`, **không** mở rộng
  `member_can_read_object` của M04: chia sẻ M04 có thể cấm tải xuống, gộp chung sẽ làm
  một tệp vừa chia sẻ vừa đính kèm đề lấy nhầm quyền.
- Nền đăng ký sẵn guard và hook cho `SUBMISSION_FILE`, `GRADE_FILE`. Codex không đăng ký
  thêm.
- Học viên phải mở nháp trước khi tải tệp: tệp đang tải nằm ngay trong nháp, nên danh
  sách tệp và khay tải lên không lệch nhau.
- `signalAssignment` chạy bằng hàm SQL vì học viên không đọc được danh sách người nhận.

**Quyết định nhỏ:**

- Hết dung lượng: học viên chỉ thấy "Lớp tạm hết chỗ lưu tệp. Hãy báo giáo viên.", không
  thấy số liệu kho.
- Thông báo về bài đã thu hồi/không còn được giao mở danh sách Bài tập thay vì báo lỗi.
- Ghi âm: ưu tiên MP4 (`.m4a`), rồi OGG; trình duyệt chỉ có WebM thì gửi như tệp WebM.
- Menu Bài tập, Chấm bài, Kết quả chưa có `href` (vẫn "Sắp có"): nhánh nào làm trang thì
  thêm `href` cho trang đó.

**Còn lại cho nhánh sau:** F-02, F-03 (`feat/m05-assignments`); F-04, F-09 và người gửi
thông báo (`feat/m05-worker`).

**Chưa kiểm:** ghi âm bằng micro thật trên Safari/iOS — `feat/m05-submissions` phải thử
trên máy thật khi làm nút Ghi âm.
