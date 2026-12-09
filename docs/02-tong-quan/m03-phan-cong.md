# M03 — Phân công và quy ước chung

Ngày 10/12/2026. M03 do hai agent làm song song trên cùng một nền: **Claude** và **Codex**. Tài liệu này là **luật chung**: cả hai phải đọc trước khi code và giữ đúng trong suốt M03. Khi tài liệu này mâu thuẫn với thói quen riêng, tài liệu này thắng; khi mâu thuẫn với thiết kế/ADR, thiết kế/ADR thắng.

Nguồn bắt buộc, theo thứ tự ưu tiên:

1. `AGENTS.md` (quy ước dự án).
2. [ADR 0006](../adr/0006-m03-schedule-attendance.md) và [thiết kế chi tiết M03](m03-thiet-ke-chi-tiet.md) (Accepted 10/12/2026; quyết định Q01–Q13 ở mục 18, **Q13 chọn khác đề xuất**).
3. [ADR 0004](../adr/0004-m02-admissions-capacity.md), [thiết kế M02](m02-thiet-ke-chi-tiet.md) cho coordinator sức chứa, completion registry, mã, link mã hóa.
4. Tài liệu này. Quy ước code M02 ([phân công M02 mục 5](m02-phan-cong.md#5-quy-ước-code-cả-hai-bên)) vẫn áp dụng, bổ sung ở mục 5 dưới đây.
5. Mã M02 hiện có làm mẫu phong cách (service, route, UI, test).

## 1. Chia việc

Nguyên tắc chia: Claude làm nền chung và phần **lịch học** (nhiều rủi ro về thời gian/múi giờ/chống trùng/link họp) cùng worker; Codex làm phần **học viên** và **điểm danh/báo vắng** (nghiệp vụ dày, dựa trên nền đã có). Hai phần ghép nhau qua hợp đồng ở mục 4, không sửa file của nhau.

| Phần                          | Người làm | Nhánh                          | Backlog        | Phạm vi                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | --------- | ------------------------------ | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nền chung                     | Claude    | `feat/m03-foundation`          | M03-00, M03-01 | Spike + schema + migration M03, `backend/domain/src/m03.ts`, `backend/services/src/m03/shared/*` (múi giờ, eligibility, mã, lesson hooks, context `MEMBER`), RLS + hàm projection, fixture test, i18n dùng chung, khung UI (tab lớp, trang chi tiết lớp học viên) có chỗ cắm. **Phải merge vào `dev` trước khi hai nhánh tính năng bắt đầu.** |
| Học viên và membership        | **Codex** | `feat/m03-students`            | M03-02         | Danh sách/hồ sơ học viên 8 tab, ghi chú, nhãn, tạm nghỉ/quay lại/thôi học, yêu cầu của học viên và xử lý, sửa sai lịch sử (preview/apply), bulk nhãn/xuất CSV, nhập email CSV (Q07), menu **Học viên**.                                                                                                                                       |
| Lịch học                      | Claude    | `feat/m03-schedule`            | M03-03, M03-04 | Recurrence/preview/DST/ngày nghỉ, buổi lẻ/bù/bổ sung, công bố, sửa theo phạm vi, hủy/khôi phục/hoàn thành/mở lại, join + lobby, `.ics`, lịch giáo viên/học viên, tab Lịch học, nút “Lưu và tạo lịch học” (Q10), hiệu ứng hoàn thành `m03.schedule`.                                                                                           |
| Điểm danh và báo vắng         | **Codex** | `feat/m03-attendance`          | M03-05, M03-06 | Roster, nháp, lưu toàn danh sách, sửa/vô hiệu, ma trận, thống kê/cảnh báo, xuất CSV; báo vắng (gửi/sửa/rút/duyệt/từ chối/đổi quyết định/ghi thay/reconfirm), đối soát; tab Điểm danh, menu **Điểm danh**, phần chuyên cần/báo vắng của học viên; lesson hooks + hiệu ứng `m03.attendance`.                                                    |
| Worker và thông báo           | Claude    | `feat/m03-worker`              | M03-07         | Sweeper nhắc học viên/giáo viên (`ReminderDispatch`), job hằng ngày (nhắc nghỉ dài, cảnh báo chuyên cần, dọn nháp/join event), email ba locale + thông báo web cho **mọi** sự kiện M03 (cả của Codex).                                                                                                                                        |
| Nghiệm thu học viên/điểm danh | **Codex** | `feat/m03-acceptance-students` | M03-08         | AT-014, AT-017, AT-018 + phần học viên/điểm danh của AT-004/005/036; race 15.2 mục 3–6.                                                                                                                                                                                                                                                       |
| Nghiệm thu lịch và chéo       | Claude    | `feat/m03-acceptance`          | M03-08         | AT-015, AT-016 + phần lịch của AT-004/005/035/036; race 15.2 mục 1, 2, 7–10; E2E chéo; cập nhật trạng thái triển khai M03.                                                                                                                                                                                                                    |

Thứ tự:

```text
feat/m03-foundation (Claude) ──► dev
   ├─► feat/m03-students (Codex) ──► dev ──► feat/m03-attendance (Codex) ──► dev ─┐
   └─► feat/m03-schedule (Claude) ──► dev ──► feat/m03-worker (Claude) ──► dev ──┤
                                                                                 └─► hai nhánh nghiệm thu
```

Codex làm **tuần tự** `students` → `attendance` (nhánh sau tạo từ `dev` sau khi PR trước đã merge). `attendance` không phải chờ `schedule`: buổi học cho test tạo bằng fixture của nền.

## 2. Nhánh, worktree, môi trường local

- Mọi nhánh tạo từ **`dev` mới nhất** sau khi `feat/m03-foundation` đã merge. Tên nhánh đúng như bảng; không thêm tiền tố tên công cụ.
- Codex làm trong **git worktree riêng**, ví dụ: `git worktree add ../QLLH-m03-students -b feat/m03-students origin/dev`. Không checkout/sửa thư mục `QLLH` gốc.
- Worktree mới chưa có env: sao chép `backend/.env` và `frontend/.env` từ thư mục gốc (không commit env).
- Dùng chung PostgreSQL/RustFS/Mailpit local (`bash scripts/compose.sh`). Migration M03 do nền áp. **Không** chạy `prisma migrate reset`, không xóa dữ liệu ngoài fixture của chính test mình.
- Cổng dev: Claude `3000`, Codex `3100` (`pnpm --filter @qllh/web exec next dev --port 3100`; E2E dùng `E2E_PORT=3100`). Chỉ **một** worker pg-boss chạy (của Claude); Codex không chạy `pnpm dev` toàn bộ, chỉ web.
- Mỗi nhánh vào `dev` qua PR riêng. Nhánh mở PR sau thì **merge `dev` vào nhánh mình** (không rebase, không force-push), chạy lại toàn bộ kiểm tra rồi mới đẩy.

## 3. Quyền sở hữu file

Quy tắc: **chỉ sửa file thuộc phần mình**. Cần đổi file của phần khác hoặc của nền → ghi yêu cầu (mục 7), không tự sửa.

| Vùng                                | Nền (Claude)                                                                                                                                             | Codex (students, attendance)                                                                                                                                                                                                                                       | Claude (schedule, worker)                                                                                                                                           |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma schema, migration            | Toàn bộ phần M03 của `schema.prisma`, migration `202612110xxx_m03_*`                                                                                     | **Không sửa.** Cần cột/index/policy → yêu cầu (mục 7)                                                                                                                                                                                                              | Migration bổ sung `2026121103xx_m03_schedule_*` nếu cần                                                                                                             |
| `backend/domain/src/m03.ts`         | Sở hữu (enums, Zod schema mọi command, giới hạn, `m03ErrorCodes`, `M03_EVENTS`, cấu hình)                                                                | Chỉ đọc. Schema/DTO riêng đặt ở `m03-students.ts`, `m03-attendance.ts`                                                                                                                                                                                             | Chỉ đọc; riêng ở `m03-schedule.ts`                                                                                                                                  |
| `backend/services/src/m03/shared/*` | Sở hữu (`tz`, `eligibility`, `codes`, `lesson-hooks`, `context`, `events`, `errors`, `settings`)                                                         | Chỉ dùng                                                                                                                                                                                                                                                           | Chỉ dùng                                                                                                                                                            |
| Service                             |                                                                                                                                                          | `services/src/m03/students/**`, `services/src/m03/attendance/**`                                                                                                                                                                                                   | `services/src/m03/schedule/**`                                                                                                                                      |
| `backend/services/src/m03/index.ts` | Tạo sẵn                                                                                                                                                  | Thêm đúng **một dòng** cho mỗi module của mình                                                                                                                                                                                                                     | Thêm đúng một dòng cho schedule                                                                                                                                     |
| `backend/database/src/index.ts`     | Sở hữu (`memberContextTransaction`)                                                                                                                      | Không sửa                                                                                                                                                                                                                                                          | Không sửa                                                                                                                                                           |
| `backend/src/index.ts` (worker)     |                                                                                                                                                          | Không sửa                                                                                                                                                                                                                                                          | Sở hữu phần M03                                                                                                                                                     |
| API `frontend/src/app/api/m03/`     |                                                                                                                                                          | `students/**`, `memberships/**`, `membership-requests/**`, `attendance/**`, `absences/**`, `disputes/**`, `lessons/[lessonId]/{attendance,absences}/**`, `classes/[classId]/attendance/**`, `me/{memberships,membership-requests,attendance,absences,disputes}/**` | `lessons/**` (trừ hai thư mục con ở cột trái), `classes/[classId]/{schedule,lessons}/**`, `holidays/**`, `admin/holidays/**`, `me/lessons/**`, `me/calendar.ics/**` |
| Trang giáo viên                     |                                                                                                                                                          | `app/(portals)/giaovien/hoc-vien/**`, `giaovien/diem-danh/**`                                                                                                                                                                                                      | `app/(portals)/giaovien/lich-day/**`                                                                                                                                |
| Trang học viên                      | Khung `app/(portals)/hocvien/lop-hoc/[membershipId]/page.tsx` có chỗ cắm                                                                                 | Nội dung các mục chuyên cần, báo vắng, đối soát, yêu cầu trong chi tiết lớp                                                                                                                                                                                        | `app/(portals)/hocvien/lich-hoc/**`; mục lịch của chi tiết lớp                                                                                                      |
| Feature UI                          | `features/m03/README.md`, stub `features/m03/schedule/class-schedule-tab.tsx`, `features/m03/attendance/class-attendance-tab.tsx`, stub các mục học viên | `features/m03/students/**`, `features/m03/attendance/**` (gồm thay stub)                                                                                                                                                                                           | `features/m03/schedule/**` (gồm thay stub)                                                                                                                          |
| Trang chi tiết lớp (M02)            | Nối hai tab Lịch học, Điểm danh vào `class-detail/types.ts` + `class-detail-screen.tsx` (bỏ cờ “Sắp có”)                                                 | Không sửa                                                                                                                                                                                                                                                          | Popup tạo lớp `class-create-dialog.tsx` (nút Q10)                                                                                                                   |
| Menu                                |                                                                                                                                                          | `teacher.ts`: chỉ mục **Học viên**, **Điểm danh**                                                                                                                                                                                                                  | `teacher.ts`: mục **Lịch dạy**; `student.ts`: mục **Lịch học**                                                                                                      |
| i18n                                | `frontend/i18n/src/m03-shared.ts` (mã lỗi `err_*`, nhãn trạng thái `m03*`), phần gộp trong `index.ts`                                                    | `m03-students.ts` (khóa `m03Students*`), `m03-attendance.ts` (khóa `m03Attendance*`)                                                                                                                                                                               | `m03-schedule.ts` (khóa `m03Schedule*`), template email M03                                                                                                         |
| Test                                | `tests/unit/m03.test.ts`, `tests/integration/m03-foundation.test.ts`, `tests/support/m03-fixtures.ts`                                                    | `tests/{unit,integration,e2e}/m03-students*`, `m03-attendance*`, `m03-absences*`                                                                                                                                                                                   | `tests/{unit,integration,e2e}/m03-schedule*`, `m03-worker*`                                                                                                         |
| Tài liệu                            | Thiết kế M03, ADR 0006, tài liệu này, `docs/02-tong-quan/README.md`                                                                                      | `docs/02-tong-quan/m03-nhat-ky-codex.md`                                                                                                                                                                                                                           | `docs/02-tong-quan/m03-nhat-ky-claude.md`, `m03-trang-thai-trien-khai.md`                                                                                           |

Các file dễ đụng nhau là `teacher.ts`, `student.ts`, `m03/index.ts`, `i18n/src/index.ts` (chỉ nền gộp): mỗi bên chỉ sửa đúng dòng của mình để git tự gộp được.

## 4. Hợp đồng giữa hai phần

Nền cung cấp, hai bên dùng nhưng không sửa:

- **Eligibility** (`m03/shared/eligibility.ts`): `statusAt(changes, at)`, `episodeWindow(changes)`, `loadMembershipChanges(tx, membershipIds)`. Bỏ qua bản ghi có `voidedAt`. Hàm projection SQL `member_lessons`/`member_lesson_join` cài cùng logic và cùng bộ ca test (`tests/unit/m03.test.ts`). Codex dùng cho roster (thiết kế 8.6) và quyền học viên (8.1); Claude dùng cho lịch học viên.
- **Lesson hooks** (`m03/shared/lesson-hooks.ts`): registry giống completion registry M02.

  ```ts
  type LessonChange =
    | { kind: "rescheduled"; lessonIds: string[] } // đổi ngày/giờ, version đã +1
    | { kind: "cancelled"; lessonIds: string[] }
    | { kind: "restored"; lessonIds: string[] };
  registerLessonHook({ key, onChange(ctx: { tx; workspaceId; now; actorId; requestId }, change) });
  runLessonHooks(ctx, change); // schedule gọi TRONG transaction, sau khi ghi Lesson
  ```

  Claude gọi `runLessonHooks` ở mọi lệnh đổi giờ/hủy/khôi phục. Codex đăng ký hook `m03.attendance.absences` để: đổi giờ → `needsReconfirm` + `AbsenceRevision RESCHEDULED`; hủy → báo vắng `PENDING/APPROVED` thành `CANCELLED`; khôi phục → **không làm gì** (không hồi sinh). Schedule **không** ghi thẳng bảng báo vắng.

- **Completion effects**: Claude đăng ký `m03.schedule` (hủy buổi tương lai, kết thúc chuỗi); Codex đăng ký `m03.attendance` (hủy báo vắng/`MembershipRequest` đang mở). Đăng ký ngay trong module service của mỗi bên (giống `m02/classrooms/lifecycle.ts`); module được nạp vì `services/src/m03/index.ts` export nó.
- **Membership**: mọi ghi `Membership`/`MembershipChange` (Codex) chạy trong `withCapacityLock` của M02 và dùng `classOccupancy`/`assertSeatAvailable`; không tự viết `FOR UPDATE`. Schedule chỉ **đọc** membership.
- **Lesson** (Claude): Codex chỉ **đọc** `Lesson` trong ngữ cảnh giáo viên (khóa `FOR UPDATE` hàng `Lesson` khi lưu điểm danh là ngoại lệ duy nhất, thiết kế 8.7) và tăng `Lesson.attendanceVersion` khi lưu; không sửa cột lịch/trạng thái.
- **Ngữ cảnh `MEMBER`**: mọi lệnh ghi của học viên dùng `memberTransaction(actor, membershipId, work)` ở `services/src/m03/shared/context.ts` (bọc `memberContextTransaction` của database); hàm tự xác minh membership thuộc `actor` và đặt `app.membership_id`. Không tự `set_config`.
- **Mã**: `nextLessonCode(tx, classId)` (Claude dùng), `nextCode(tx, workspaceId, "BV")` (Codex dùng trong `MEMBER`).
- **Sự kiện**: chỉ dùng tên trong `M03_EVENTS`. Codex ghi outbox đúng tên + payload tối thiểu (ID, không PII/ghi chú/link); Claude viết email/thông báo cho sự kiện đó ở `feat/m03-worker`. Cần tên mới → yêu cầu (mục 7).
- **Điểm cắm UI**: `ClassScheduleTab` và `ClassAttendanceTab` nhận props `{ classId: string; readOnly: boolean }`; các mục học viên trong chi tiết lớp nhận `{ classId: string; membershipId: string }`. Giữ nguyên chữ ký props.
- **Nhắc điểm danh** (worker, Claude) đọc số kết quả đã lưu bằng truy vấn chỉ-đọc; không gọi service attendance.

## 5. Quy ước code bổ sung cho M03

Giữ toàn bộ [mục 5 phân công M02](m02-phan-cong.md#5-quy-ước-code-cả-hai-bên) (service `(actor, rawInput)` + Zod, `teacherTransaction`, `expectedVersion`, audit + outbox cùng transaction, `m03Error("CODE")`, route mỏng, UI dùng component sẵn có, i18n đủ ba locale, test integration với PostgreSQL thật, Conventional Commits tiếng Anh + chú thích tiếng Việt, không dependency mới, không seed). Bổ sung:

- **Thời gian**: mọi quyết định (cửa sổ báo vắng, sửa 7 ngày, join, nhắc) dùng giờ database (`dbNow(tx)`/`lock.now`). Không `new Date()` cho nghiệp vụ. Chuyển giờ địa phương ↔ UTC **chỉ** qua `m03/shared/tz.ts`; không tự cộng offset, không cộng `7 × 24h`.
- **Ngày hiệu lực** (Q05): input `YYYY-MM-DD` theo múi giờ lớp → `effectiveAt = 00:00` địa phương qua `tz.ts`.
- **Link họp**: không bao giờ vào outbox, audit, revision, log, CSV, `.ics`, DTO học viên. DTO giáo viên có link đầy đủ (Q13).
- **Không tự tạo điểm danh**: không có code path nào tạo `Attendance` ngoài lệnh “lưu toàn danh sách” của giáo viên (test kiểm tra mở màn/duyệt báo vắng/join không tạo hàng).
- **Ghi chú nội bộ** (`StudentNote`, `LessonPrivateNote`, `AttendancePrivateNote`) không join vào DTO học viên; test DTO học viên bằng whitelist khóa.
- Kiểm tra trước bàn giao: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm build`, `pnpm test:integration` cho file của mình, E2E/a11y cho màn mới; ghi rõ test chưa chạy.

## 6. Định nghĩa xong của mỗi nhánh

- Mọi mã SRS trong phạm vi nhánh có service + API + UI + test, hoặc được ghi “chưa làm, lý do” trong nhật ký.
- Không có đường ghi `Membership` ngoài coordinator; không có đường đọc `Lesson` của học viên ngoài hàm projection; không có `Attendance` tạo ngoài lệnh lưu.
- Trang mới có `metadata` tiêu đề đã dịch; ba locale; Sáng/Tối/Theo thiết bị; mobile 390 px.
- Bộ kiểm tra ở mục 5 PASS; PR mô tả phạm vi, test đã chạy/chưa chạy, mã SRS, mọi chỗ lệch thiết kế.

## 7. Trao đổi giữa hai agent

- Mỗi bên ghi nhật ký: Codex ở `docs/02-tong-quan/m03-nhat-ky-codex.md`, Claude ở `m03-nhat-ky-claude.md`. Nội dung: việc đã xong, quyết định nhỏ, mục **“Yêu cầu”** (đổi schema/RLS/shared/sự kiện/mã lỗi/fixture).
- Claude trả lời yêu cầu bằng một PR nhỏ vào `dev` (đổi nền) và ghi commit vào nhật ký của Codex; Codex merge `dev` vào nhánh mình.
- Câu hỏi nghiệp vụ chưa có trong thiết kế: **dừng phần đó**, ghi vào nhật ký, làm phần khác; không tự đặt quy tắc nghiệp vụ mới.

## 8. Giao việc cho Codex (dán nguyên văn)

### 8.1 `feat/m03-students`

```text
Bạn làm phần "Học viên và membership" của M03 trong repo QLLH.

Đọc trước (bắt buộc): AGENTS.md; docs/adr/0006-m03-schedule-attendance.md;
docs/02-tong-quan/m03-thiet-ke-chi-tiet.md (mục 2, 3, 5.1, 6, 7.1, 8.1, 8.2, 10–13, 15, 18);
docs/02-tong-quan/m03-phan-cong.md (toàn bộ — đây là luật chung, nhất là mục 3 quyền sở hữu file và mục 4 hợp đồng).

Làm việc trong worktree riêng tạo từ origin/dev mới nhất:
  git worktree add ../QLLH-m03-students -b feat/m03-students origin/dev
Sao chép backend/.env, frontend/.env từ thư mục gốc. Web chạy cổng 3100. Không chạy worker.

Phạm vi (SRS STUDENT-001–045, thiết kế 5.1, 7.1, 8.1, 8.2, 12.1):
- Danh sách học viên workspace một dòng/người, tìm/lọc/thống kê, bulk nhãn/xuất CSV.
- Hồ sơ 8 tab theo mẫu trang chi tiết lớp (Tổng quan; Lớp hiện tại; Lịch sử; Điểm danh — để
  "Sắp có" tới khi nhánh attendance làm; Bài tập/kết quả "Sắp có"; Học phí = phí snapshot,
  "Chưa có sổ cái"; Ghi chú riêng; Lịch sử thay đổi).
- Ghi chú nội bộ cấp workspace/lớp, nhãn (≤10, ≤30 ký tự).
- Tạm nghỉ (giữ/trả chỗ), quay lại (kiểm tra chỗ; lớp đầy → CLASS_FULL, giữ PAUSED),
  thôi học; ngày hiệu lực theo Q05; mọi lệnh trong withCapacityLock.
- MembershipRequest của học viên (ngữ cảnh MEMBER qua memberTransaction) và xử lý của giáo viên.
- Sửa sai lịch sử membership: preview tác động rồi apply có lý do (thiết kế 8.2).
- Nhập email từ CSV (Q07): đọc file ở trình duyệt, xem trước, gửi lô ≤20 qua API mời M02.
- Menu giáo viên "Học viên"; mục "Yêu cầu" trong chi tiết lớp của học viên.

Không làm: điểm danh, báo vắng, lịch học, email/worker, schema/migration, file của nền.
Cần đổi nền → ghi mục "Yêu cầu" trong docs/02-tong-quan/m03-nhat-ky-codex.md rồi làm phần khác.

Xong khi: đủ mục 6 của m03-phan-cong.md; pnpm lint/typecheck/format:check/test/build và
test:integration cho file của bạn PASS; mở PR vào dev, ghi mã SRS, test đã/chưa chạy, chỗ lệch thiết kế.
```

### 8.2 `feat/m03-attendance`

```text
Bạn làm phần "Điểm danh và báo vắng" của M03 trong repo QLLH. Bắt đầu sau khi PR
feat/m03-students đã merge vào dev.

Đọc trước (bắt buộc): AGENTS.md; docs/adr/0006-m03-schedule-attendance.md;
docs/02-tong-quan/m03-thiet-ke-chi-tiet.md (mục 5.3, 6, 7.3, 8.6–8.10, 8.13, 9 SQ-M03-04/05,
10–15, 18 — Q02, Q03, Q12); docs/02-tong-quan/m03-phan-cong.md (toàn bộ).

Worktree riêng từ origin/dev mới nhất:
  git worktree add ../QLLH-m03-attendance -b feat/m03-attendance origin/dev

Phạm vi (SRS ATTENDANCE-001–057):
- Roster theo lịch sử membership tại startsAt (dùng eligibility của nền), ngoại lệ late-join có lý do.
- Màn điểm danh một buổi: gợi ý PRESENT, nháp (AttendanceDraft), lưu toàn danh sách với
  expectedAttendanceVersion (lệch → 409 ATTENDANCE_STALE), sửa có lý do, quá 7 ngày kể từ lần lưu
  đầu cần xác nhận (Q03), vô hiệu có lý do.
- Ma trận học viên × buổi, thống kê lớp, công thức chuyên cần 8.10 (ví dụ 7/9 = 77,78%),
  cảnh báo; xuất CSV.
- Báo vắng: gửi ≤10 buổi (MEMBER), một yêu cầu hiện hành = PENDING/APPROVED (Q02), sửa/rút,
  duyệt/từ chối/đổi quyết định, giáo viên ghi thay; đối soát trong hạn.
- Đăng ký lesson hook m03.attendance.absences (đổi giờ → needsReconfirm; hủy → CANCELLED;
  khôi phục → không hồi sinh) và completion effect m03.attendance.
- Thay stub ClassAttendanceTab; menu giáo viên "Điểm danh"; mục chuyên cần/báo vắng/đối soát
  trong chi tiết lớp của học viên; bật tab Điểm danh trong hồ sơ học viên.

Không làm: sửa Lesson ngoài attendanceVersion, lịch học, email/worker, schema/migration, file nền.

Xong khi: như nhánh students; thêm test race 15.2 mục 4–6 với PostgreSQL thật.
```

### 8.3 `feat/m03-acceptance-students`

Giao sau khi `feat/m03-attendance` và `feat/m03-worker` đã vào `dev`; nội dung theo dòng tương ứng ở mục 1 và thiết kế mục 15.1. Claude sẽ bổ sung prompt cụ thể tại đây khi tới giai đoạn này.

## 9. Ghi chú

- Nhánh `feat/m03-foundation` là việc đầu tiên; trước khi nó merge, Codex chỉ đọc tài liệu.
- Mọi thay đổi phân công (đổi người làm, đổi quyền sở hữu file) ghi vào tài liệu này qua PR, không thỏa thuận ngầm.
