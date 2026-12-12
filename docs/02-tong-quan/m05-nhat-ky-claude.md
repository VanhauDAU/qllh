# M05 — Nhật ký phía Claude

Ghi việc đã xong, quyết định nhỏ và trả lời mục "Yêu cầu" của Codex (xem
[phân công](m05-phan-cong.md) mục 7). Mới nhất ở trên.

## 12/12/2026 — Worker và vòng đời (`feat/m05-worker`, M05-05, M05-06)

**Đã xong:**

- **Thông báo web** cho mọi sự kiện M05 (`services/src/m05/worker/dispatch.ts`), không email.
  Trạng thái và người nhận đọc lại lúc gửi. Vào lớp nhận nhiều bài thì gộp một thông báo;
  học viên nộp bài gộp theo bài trong 10 phút.
- **Nhắc hạn** trước 24 giờ và 1 giờ theo hạn hiệu lực của từng học viên (`m05-reminders`,
  mỗi 5 phút). Đổi hạn thì nhắc theo hạn mới.
- **Hẹn đăng thất bại:** hiện ở Việc cần làm và trong trình soạn, kèm phần còn thiếu.
- **Kết thúc lớp:** đóng bài đang mở, hủy hẹn đăng, cảnh báo số bài chưa chấm và chưa trả.
  Mở lại lớp không tự mở lại bài.
- **Buổi nháp có bài tập** không xóa được (F-04). Sửa luôn lỗi có sẵn: kết thúc lớp bị hỏng
  khi buổi nháp có tài liệu, nhận xét; nay giữ lại các buổi đó.
- **Dọn dẹp:** tệp chỉ còn ở bài đã bị thay (không có bản chấm), tệp gỡ khỏi nháp, nháp của
  bài đóng hoặc thu hồi quá 30 ngày. Tệp xóa hẳn sau thời gian chờ của M04.

**Trả lời Codex (bài nộp, chấm điểm):**

- PDF của `/api/m05/me/files/**` đã mở ngay trong trang, gồm cả tệp chữa.
- Câu báo hết dung lượng cho học viên: khay tải đã có sẵn (`CLASS_QUOTA_EXCEEDED`).
- Dọn tệp sau khi thay bài: xong. Bộ đếm tự thay: đếm theo `canSubmit`, lần `RETAINED` giữ
  nguyên trạng thái.
- Đã thêm `attemptId` vào sự kiện đề nghị xem lại (`grading/member.ts`) để thông báo mở đúng
  lần nộp.

**Đã kiểm:** `m05-worker.test.ts` 16 ca, gồm hai ca cạnh tranh 10 và 11 (mục 15.2) lặp 20
vòng. Toàn bộ test tích hợp đạt; ca gửi thư cần worker nên chạy riêng.

**Còn theo dõi:** E2E phía học viên và trình soạn thỉnh thoảng hỏng khi máy chạy cùng lúc bộ
test khác (trang báo "Chưa tải được", một lần lưu nháp trả `WORKSPACE_NOT_FOUND`). Khi máy
rảnh chạy lặp 5 lần đều đạt, ép tải 3.600 lượt đọc không tái hiện. Chưa rõ nguyên nhân.

## 12/12/2026 — Đề bài (`feat/m05-assignments`, M05-02)

**Đã xong:**

- **Service** `services/src/m05/assignments/**`: soạn (tự lưu, chống ghi đè), công bố, hẹn
  giờ, đổi hạn, sửa đề (nhỏ/đổi yêu cầu), giao thêm/bỏ giao, đóng, mở lại, thu hồi, nhân
  bản, xóa nháp, gắn/gỡ buổi.
- **Giao diện giáo viên:** trang Bài tập, trình soạn, trang chi tiết bốn tab, tab Bài tập của
  lớp, mục Bài tập của buổi trong Chương trình và trang giảng dạy theo buổi.
- **Học viên:** thấy bài của buổi trong tab Chương trình, chỉ gồm bài mình được giao.
- **Kho tài liệu:** tệp đang nằm trong bài tập được tính là "đang dùng" và cảnh báo khi xóa.
- **Worker:** hàng đợi `m05-assignment-publish` công bố bài đã hẹn. Làm luôn ở nhánh này
  thay vì `feat/m05-worker`, vì nút Hẹn giờ không có worker thì vô nghĩa.

**Codex cần biết:**

- **Thứ tự khóa:** Workspace (`lockWorkspaceShared`, KEY SHARE) → Lớp/Membership → Bài →
  Đối tượng → Bài nộp. Mọi lệnh ghi phải theo đúng thứ tự này. Thiếu bước Workspace thì
  công bố bài và học viên quay lại lớp khóa chéo nhau; migration `202612240001_m05_lock_order`
  sửa phía SQL, test "không khóa chéo" giữ lại trong `m05-assignments.test.ts`.
- **Cờ `GRADING_ENABLED`** ở `frontend/src/features/m05/shared/links.ts`: `feat/m05-grading`
  bật khi màn chấm và Bảng điểm có thật (được phép sửa đúng dòng này). Bật xong thì nút
  Chấm/Xem ở tab Bài nộp, menu chọn Bảng điểm ở tab lớp tự hiện.
- Hai hộp thoại Gia hạn và Yêu cầu nộp lại của `feat/m05-submissions` đã nối vào menu từng
  học viên ở `features/m05/assignments/detail/targets-tab.tsx`. Bài của buổi ở Chương trình
  phía học viên mở trang làm bài.

**Trả lời yêu cầu ở nhật ký Codex (bài nộp):** cả bốn việc làm ở `feat/m05-worker`, gồm
header nhúng PDF cho `/api/m05/me/files/**`, câu báo hết dung lượng ở khay tải, dọn tệp mất
tham chiếu sau khi thay bài, và bộ đếm tự thay trong `m05_member_submit`.

**Chưa có, thuộc nhánh sau:**

- Gửi thông báo tới học viên: `feat/m05-worker`. Trước khi có, bật "Thông báo cho học viên
  khi giao bài" chỉ lưu lựa chọn và ghi sự kiện.
- "Hẹn đăng thất bại" chưa hiện ở Việc cần làm: `feat/m05-worker`.

**Đã kiểm:** unit, tích hợp, E2E `m05-assignments.spec.ts` (375/768/1280, Việt-sáng,
Trung-tối, axe, tràn ngang). Tải tệp từ máy và hẹn giờ đã thử với worker, RustFS thật ở
local; hai bước này không nằm trong E2E tự động vì E2E không chạy worker.

**Chưa kiểm:** điện thoại thật, Safari, R2.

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
