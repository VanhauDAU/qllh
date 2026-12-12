# M05 — Phân công và quy ước chung

Ngày 12/12/2026. Trạng thái: **Áp dụng** — [thiết kế chi tiết M05](m05-thiet-ke-chi-tiet.md) và [ADR 0011](../adr/0011-m05-assignments-grading.md) đã được chủ dự án duyệt (Q01–Q15).

M05 do hai agent làm: **Claude** và **Codex**. Cả hai đọc tài liệu này trước khi code. Khi mâu thuẫn, thứ tự ưu tiên là:

1. `AGENTS.md` và [quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md).
2. [ADR 0011](../adr/0011-m05-assignments-grading.md) và [thiết kế M05](m05-thiet-ke-chi-tiet.md), gồm Q01–Q15 ở mục 18.
3. [ADR 0012](../adr/0012-realtime-sse-notifications.md), [ADR 0013](../adr/0013-thay-nhat-ky-bang-nhan-xet.md) và [thiết kế Nhận xét · Chương trình](m04-nhan-xet-chuong-trinh-thiet-ke.md) (mục 0 "mỗi việc một nơi", mục 4.1 tự lưu, mục 7.1 quyền theo trạng thái lớp); [ADR 0015](../adr/0015-cong-bo-chuong-trinh-snapshot.md): học viên chỉ đọc bản giáo án đã công bố, không đọc `LessonPlan`.
4. Tài liệu này; quy ước code của [M02 mục 5](m02-phan-cong.md#5-quy-ước-code-cả-hai-bên), [M03 mục 5](m03-phan-cong.md#5-quy-ước-code-bổ-sung-cho-m03), [M04 mục 5](m04-phan-cong.md#5-quy-ước-code-bổ-sung-cho-m04) vẫn áp dụng, trừ các đoạn về nhật ký và Tiptap đã bỏ.

## 1. Chia việc

- **Claude** làm phần dùng chung và rủi ro cao: schema, RLS, đường tải tệp của học viên, đề bài, worker, vòng đời.
- **Codex** làm trọn hai luồng người dùng dựa trên nền: **học viên nộp bài** và **giáo viên chấm bài**.

| Thứ tự | Phần                | Người làm | Nhánh                          | Backlog        | Phạm vi                                                                                                                                                                                                                                                                                  |
| ------ | ------------------- | --------- | ------------------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | Nền                 | Claude    | `feat/m05-foundation`          | M05-00, M05-01 | Spike, schema, migration, RLS, projection và hàm ghi của học viên, tải tệp `SUBMISSION_FILE`/`GRADE_FILE`, membership hook, `class-access-rules`, hạn/điểm chính thức (hàm thuần), fixture, realtime, i18n chung, chỗ cắm giao diện, cấu hình Admin. **Vào `dev` trước mọi nhánh khác.** |
| 2a     | Đề bài              | Claude    | `feat/m05-assignments`         | M05-02         | Soạn, công bố, hẹn giờ, đối tượng, hạn, sửa đề, đóng/mở/thu hồi, nhân bản, xóa; trang Bài tập, trang chi tiết, trình soạn, chế độ Danh sách của tab lớp, ô Bài tập trong Chương trình; grant tệp đề.                                                                                     |
| 2b     | Bài nộp             | **Codex** | `feat/m05-submissions`         | M05-03         | Nháp, tải tệp, ghi âm, nộp, thay, muộn; gia hạn cá nhân và yêu cầu nộp lại (service + API + hộp thoại); menu **Bài tập** và trang bài của học viên, tab Bài tập trong lớp của học viên.                                                                                                  |
| 3a     | Chấm điểm           | **Codex** | `feat/m05-grading`             | M05-04, M05-07 | Chấm nháp, trả, trả hàng loạt, sửa, đề nghị xem lại, ghi chú riêng, tệp chữa; menu **Chấm bài**, màn chấm, chế độ **Bảng điểm**, đánh giá tổng kết, ô Bài tập trong Nhận xét, hồ sơ học viên; menu **Kết quả** của học viên; thống kê và CSV.                                            |
| 3b     | Worker, vòng đời    | Claude    | `feat/m05-worker`              | M05-05, M05-06 | Hẹn công bố, nhắc hạn, dọn nháp, gửi thông báo cho **mọi** sự kiện M05, kết thúc lớp, lesson hook, quyền theo membership, workspace khóa.                                                                                                                                                |
| 4      | Nghiệm thu nộp/chấm | **Codex** | `chore/m05-acceptance-grading` | M05-08         | AT-025, AT-026; race 15.2 mục 1–3, 6–9, 11; E2E nộp và chấm.                                                                                                                                                                                                                             |
| 4      | Nghiệm thu chung    | Claude    | `chore/m05-acceptance`         | M05-08         | AT-024; phần M05 của AT-004/005/035/036; race 4, 5, 10; E2E chéo; `m05-trang-thai-trien-khai.md`.                                                                                                                                                                                        |

```text
feat/m05-foundation (Claude) ──► dev
   ├─► feat/m05-assignments (Claude) ──► dev ──► feat/m05-worker (Claude) ──► dev ─┐
   └─► feat/m05-submissions (Codex) ───► dev ──► feat/m05-grading (Codex) ──► dev ─┴─► hai nhánh nghiệm thu
```

Codex **không phải chờ** nhánh đề bài: nền có fixture tạo bài đã công bố kèm đối tượng giao. Bước 3a chỉ bắt đầu khi `feat/m05-submissions` đã vào `dev`.

## 2. Nhánh, worktree, môi trường

- Tạo nhánh từ `dev` mới nhất, trong **worktree riêng**, ví dụ `git worktree add ../QLLH-m05-submissions -b feat/m05-submissions origin/dev`. Không sửa thư mục `QLLH` gốc.
- Sao chép `backend/.env` và `frontend/.env` từ thư mục gốc, không commit. Đặt `VIRUS_SCANNER=none`.
- Dùng chung PostgreSQL/RustFS/Mailpit local. Không `prisma migrate reset`, không xóa dữ liệu ngoài fixture của test mình, không seed.
- Cổng web: Claude `3000`, Codex `3100` (`E2E_PORT=3100`). Chỉ một worker pg-boss chạy (của Claude); Codex gọi hàm job trực tiếp trong test.
- Nhánh mở PR sau thì merge `dev` vào nhánh mình (không rebase, không force-push), chạy lại kiểm tra rồi đẩy.
- **Không ai tự merge PR.** Chủ dự án duyệt và merge.

## 3. Quyền sở hữu file

Chỉ sửa file thuộc phần mình. Cần đổi file của phần khác thì ghi yêu cầu (mục 7).

| Vùng                                                                                     | Claude                                                                                               | Codex                                                                                                                                                     |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma schema, migration, RLS, hàm SQL                                                   | Toàn bộ M05                                                                                          | **Không sửa**                                                                                                                                             |
| `backend/domain/src/`                                                                    | `m05.ts`, `m05-deadline.ts`, `m05-grade.ts`, `m05-assignments.ts`, `class-access-rules.ts`           | `m05-submissions.ts`, `m05-grading.ts` (Zod lệnh của mình)                                                                                                |
| `backend/services/src/m05/`                                                              | `shared/**`, `assignments/**`, `worker/**`, `index.ts`                                               | `submissions/**` (gồm gia hạn, nộp lại), `grading/**`                                                                                                     |
| `backend/services/src/{m02,m03,m04}/**`, `backend/src/**`                                | Phần nối M05                                                                                         | Không sửa                                                                                                                                                 |
| `frontend/src/app/api/m05/`                                                              | `assignments/**` (trừ `[id]/export.csv`, `[id]/stats`), `admin/**`                                   | `me/**`, `targets/**`, `attempts/**`, `grades/**`, `disputes/**`, `classes/**`, `memberships/**`, `assignments/[id]/export.csv`, `assignments/[id]/stats` |
| Trang giáo viên `giaovien/(shell)/`                                                      | `bai-tap/**`                                                                                         | `cham-bai/**`                                                                                                                                             |
| Trang học viên `hocvien/(shell)/`                                                        | —                                                                                                    | `bai-tap/**`, `ket-qua/**`                                                                                                                                |
| `frontend/src/features/m05/`                                                             | `shared/**`, `assignments/**`                                                                        | `submissions/**`, `grading/**`                                                                                                                            |
| Chỗ cắm ở M02/M03/M04 (tab lớp, Chương trình, Nhận xét, hồ sơ học viên, menu, trang chủ) | Nền nối sẵn bằng component rỗng ở `features/m05`                                                     | Chỉ thay ruột component rỗng của mình                                                                                                                     |
| Realtime `catalog.ts`, `live-sync.ts`, `resolveTarget`                                   | Nền thêm đủ mọi loại ở thiết kế 12.7–12.8                                                            | Không sửa                                                                                                                                                 |
| i18n `frontend/i18n/src/`                                                                | `m05-errors.ts`, `m05-shared.ts`, `m05-assignments.ts`, `index.ts`                                   | `m05-submissions.ts`, `m05-grading.ts` (nền tạo sẵn file rỗng đã gộp)                                                                                     |
| Test                                                                                     | `m05.test.ts`, `m05-foundation*`, `m05-assignments*`, `m05-worker*`, `tests/support/m05-fixtures.ts` | `m05-submissions*`, `m05-grading*`, `m05-acceptance-grading*`                                                                                             |
| Tài liệu                                                                                 | Thiết kế, ADR, tài liệu này, `m05-nhat-ky-claude.md`, `m05-trang-thai-trien-khai.md`                 | `m05-nhat-ky-codex.md`                                                                                                                                    |

## 4. Hợp đồng do nền cung cấp

Đã chốt theo PR nền. Codex dùng, không sửa, không viết bản thứ hai. Mọi tên dưới đây export từ `@qllh/services` (service) hoặc `@qllh/domain` (hàm thuần).

- **Hạn** (`domain/m05-deadline.ts`, hàm thuần): `effectiveDue(target, assignment, openResubmit)`, `canSubmit(state, now) → { allowed, late, replaces, reason }`, `isOverdue(state, now)`, `submissionLabel(state, now)`. Chữ: `m05SubmitBlocked_<reason>`, `m05SubmissionState_<nhãn>`.
- **Điểm** (`domain/m05-grade.ts`): `validateGrade(config, input, { complete })`, `validGradeConfig`, `officialGrade(attempts)`, `formatGrade(grade)`.
- **Quyền theo trạng thái lớp:** `classAllows("assignments" | "grading", classStatus)`.
- **Học viên đọc** (`m05/shared/member-access.ts`), chạy trong `studentReadTransaction`: `memberAssignments`, `memberAssignment`, `memberAssignmentDetail`, `memberSubmission`, `memberResults`, `memberFinalEvaluations`; `memberDeadlineState(row, max)` đổi một hàng thành trạng thái cho `canSubmit`. Không truy vấn bảng trực tiếp (RLS trả rỗng).
- **Học viên ghi** (`m05/shared/member-write.ts`), chạy trong `memberTransaction`, bọc `withM05Errors`. Thứ tự bắt buộc: `lockMemberAssignment` → `canSubmit(state, now)` → `openMemberDraft` / `saveMemberDraft` / `detachMemberFile` / `submitMemberDraft`. Đề nghị xem lại: `openMemberDispute`, `withdrawMemberDispute`. Nền lo quyền và bất biến; service Codex lo thứ tự nghiệp vụ, audit, outbox, mã lỗi.
- **Giáo viên ghi:** `lockAssignment`, `lockTarget` trước khi đổi bài/đối tượng (thứ tự khóa cố định, tránh deadlock); `recordM05` ghi audit + sự kiện; `readM05Settings` đọc giới hạn.
- **Tải tệp:** học viên dùng `/api/m05/me/uploads` (nền đã có đủ route), giáo viên tải tệp chữa dùng `/api/m04/uploads` với `purpose: "GRADE_FILE"`, `context: { gradeRevisionId }`. Giao diện chỉ cần `FileUploader` với đúng `purpose` và `context` (`{ membershipId, assignmentId }` cho bài nộp). **Phải mở nháp trước khi cho chọn tệp**; tệp đang tải tự nằm trong nháp. Guard và hook do nền đăng ký, Codex không đăng ký thêm, không gọi S3, không ghi `MediaAsset`.
- **Phục vụ tệp:** học viên mở tệp đề, bài nộp của mình, tệp chữa đã trả qua `memberFileHref(membershipId, assetId, download?)`; giáo viên dùng route tệp của M04. Giao diện xem bằng `FilePreview`. Không đưa URL ký vào JSON, log, audit, thông báo.
- **Ghi âm:** `pickRecordingFormat()`, `recordingFile()` ở `features/m05/shared/recording.ts`; trả null thì ẩn nút Ghi âm.
- **Sự kiện:** chỉ tên trong `M05_EVENTS`, payload chỉ có ID. Claude viết phần gửi thông báo.
- **Đồng bộ màn hình:** `signalAssignment(tx, assignmentId, "assignments_changed" | "grading_changed", { teacherOnly? })` của nền tự chọn đúng người nhận (thiết kế 12.8). **Không** dùng `signalClassChanged` cho bài tập vì sẽ báo cả lớp về bài riêng.
- **Link:** `features/m05/shared/links.ts` (`assignmentHref`, `gradingHref`, `gradebookHref`, `memberAssignmentHref`, `memberResultsHref`, `memberFileHref`). Không tự ghép URL. Phần kết quả trên trang bài của học viên phải có `id="ket-qua"` (thông báo trả điểm mở tới đó).
- **Component rỗng của Codex** (thay ruột, giữ tên và props): `submissions/member-assignments-section.tsx`, `grading/member-results-section.tsx`, `grading/gradebook-panel.tsx`, `grading/lesson-homework-panel.tsx`, `grading/student-results-tab.tsx`.
- **Bỏ "Sắp có":** khi trang/tab của mình chạy được, Codex được sửa đúng các dòng sau: `href` của mục menu tương ứng ở `portals/navigation/{student,teacher}.ts`, cờ `coming` của hai tab ở `m03/student/student-class-tabs.tsx`, badge `bai-tap` ở `m03/students/student-detail-screen.tsx`.
- **Tự lưu:** `useVersionedAutosave` và `AutosaveConflictNotice`. Không viết bộ tự lưu khác.
- **Fixture** (`tests/support/m05-fixtures.ts`): `m05Assignment` (cả lớp/riêng, có/không hạn, cho muộn, kèm đối tượng giao), `m05Revision`, `m05Attempt`, `m05Grade`, `m05Resubmit`, `m05Asset`, `setAssignmentStatus`.

## 5. Quy ước code bổ sung

- Không dependency mới. Không HTML, không Tiptap, không `dangerouslySetInnerHTML`. Đề, nhận xét, bài làm render như chữ, giữ xuống dòng.
- Mọi quyết định hạn/muộn/đối soát dùng `dbNow(tx)`, không `new Date()`.
- Không tự tính trung bình, tổng, xếp hạng; không hiện 0 cho chưa nộp hoặc chưa chấm.
- Ghi chú riêng và nháp chấm không bao giờ vào DTO học viên; test bằng whitelist khóa.
- Học viên khác gọi ID bài riêng phải nhận 404, không phải 403.
- Trước bàn giao: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm build`, `pnpm test:integration`, E2E/a11y cho màn mới. Ghi rõ test nào chưa chạy và vì sao.

### 5.1 Giao diện và trải nghiệm (bắt buộc)

Chủ dự án coi giao diện là phần quan trọng nhất của PR. Màn rối, lệch phong cách hoặc khó dùng sẽ phải làm lại.

**Trước khi code giao diện:** mở và dùng thử các màn mẫu đang chạy — chi tiết lớp, tab Điểm danh (Bảng/Buổi), tab Nhận xét, tab Chương trình, Kho tài liệu. Màn mới phải trông như cùng một sản phẩm.

- **Một màn, một việc chính.** Mỗi màn có đúng một nút chính màu chủ đạo; hành động khác vào menu "⋯". Không hai tầng tab, không lặp tiêu đề, không thẻ lồng thẻ.
- **Dùng thành phần có sẵn:** `PageHeader`, `SectionTabs`, `DataPanel`/`EmptyState`, `FilterBar`, `ActionDialog`, `StatusBadge`, `ListPagination`, `BackButton`, `MascotNotice`, `FileUploader`, `FilePreview`, `AutosaveConflictNotice`. Không dựng bản thứ hai.
- **Mobile trước.** Học viên chủ yếu dùng điện thoại. Làm màn 375 px trước, rồi 768 px, rồi desktop. Không tràn ngang, vùng chạm ≥ 44 px, nút chính dính đáy và không bị bàn phím che, bảng chuyển thành danh sách.
- **Gọn.** Chữ phụ ngắn, số liệu một dòng, không khối trống lớn, không đoạn giải thích dài. Thông tin ít dùng thì thu gọn.
- **Nút nói rõ việc:** "Nộp bài", "Thay bài nộp", "Trả kết quả", không dùng "Lưu", "OK", "Xác nhận". Hộp thoại ghi hậu quả bằng số người và thời hạn cụ thể.
- **Luôn biết đang ở đâu:** đang tải (khung xương), trống (một câu + bước tiếp theo), lỗi (câu dễ hiểu + "Thử lại"), đang lưu/đã lưu/chưa lưu. Nút bị khóa phải nói lý do ngay bên cạnh.
- **Chữ cho người dùng:** không lộ "revision", "attempt", "target", "draft", mã lỗi. Đủ `vi`/`en`/`zh-CN`; Sáng/Tối/Theo thiết bị. Chữ Trung và tên dài không vỡ bố cục.
- **Màu:** màu chủ đạo chỉ cho điểm nhấn; trạng thái theo `StatusBadge`, luôn kèm chữ hoặc biểu tượng, không chỉ dựa vào màu.
- **Tự kiểm bằng trình duyệt thật:** mỗi màn ở 375, 768 và 1280 px, Sáng và Tối, `vi` và `zh-CN`, với dữ liệu trống, ít, nhiều và tên dài. Sửa xong mới chụp ảnh lưu `tests/e2e/screenshots/m05-*` và đính vào PR. axe không có lỗi serious/critical.

## 6. Định nghĩa xong của mỗi nhánh

- Mọi mã SRS trong phạm vi có service + API + UI + test, hoặc ghi "chưa làm, lý do" trong nhật ký.
- Không có component rỗng hay chữ "Sắp có" còn lại trong phần mình.
- Trang mới có `metadata` đã dịch; đạt mục 5.1; kiểm tra mục 5 PASS.
- PR ghi: phạm vi, mã SRS, test đã chạy/chưa chạy, ảnh chụp, chỗ lệch thiết kế.

## 7. Trao đổi và quy trình PR

1. Mỗi bên ghi nhật ký (`m05-nhat-ky-codex.md`, `m05-nhat-ky-claude.md`): việc đã xong, quyết định nhỏ, mục **"Yêu cầu"** khi cần đổi nền.
2. Claude trả lời yêu cầu bằng PR nhỏ vào `dev` và ghi commit vào nhật ký của bên yêu cầu.
3. Gặp câu hỏi nghiệp vụ chưa có trong thiết kế: dừng phần đó, ghi lại, làm phần khác. Không tự đặt quy tắc.
4. Merge `dev` vào nhánh, chạy đủ kiểm tra, mở PR vào `dev`, chờ chủ dự án duyệt.
5. M05 hoàn thành khi chủ dự án merge PR nghiệm thu chung.

## 8. Giao việc cho Codex (dán nguyên văn)

### 8.1 `feat/m05-submissions` — đã xong (PR 150)

```text
Bạn làm phần "Bài nộp của học viên" (M05-03) trong repo QLLH.

Nền M05 đã vào dev (PR 149, commit 5c3ce37). Claude đang làm song song nhánh
feat/m05-assignments (giáo viên soạn và giao bài); bạn không phải chờ nhánh đó.

ĐỌC TRƯỚC
1. AGENTS.md, docs/HUONG-DAN-AI.md, docs/01-phan-tich/quy-tac-luu-tru-v1.md
2. docs/02-tong-quan/m05-phan-cong.md — đọc hết; đây là luật làm việc
3. docs/02-tong-quan/m05-thiet-ke-chi-tiet.md — nhất là 5.3, 7.2, 8.4–8.7, 8.14, 11,
   12.5, 12.8, 13, 15.2 và các quyết định Q01–Q15 ở mục 18
4. docs/adr/0011, 0012, 0013
5. docs/02-tong-quan/m05-nhat-ky-claude.md — chỗ nền làm khác thiết kế ban đầu
6. Mã nền: backend/services/src/m05/shared, backend/domain/src/m05*.ts,
   frontend/src/features/m05/shared, tests/integration/m05-foundation.test.ts (ví dụ gọi
   đúng từng hàm), tests/support/m05-fixtures.ts

CHUẨN BỊ
- git fetch, rồi: git worktree add ../QLLH-m05-submissions -b feat/m05-submissions origin/dev
- Sao chép backend/.env và frontend/.env từ thư mục gốc, không commit. VIRUS_SCANNER=none
- Web chạy cổng 3100: đặt E2E_PORT=3100, BETTER_AUTH_URL và NEXT_PUBLIC_APP_URL
  =http://localhost:3100, nếu không sẽ không đăng nhập được. Kho tệp local đã cho phép
  cổng 3000, 3100, 3200. Database local đã có bảng M05, không cần chạy migration.
- Không chạy worker. Không migrate reset. Không seed. Test xong phải dọn fixture của mình.

NỀN ĐÃ CÓ, DÙNG LẠI, KHÔNG VIẾT BẢN THỨ HAI (phân công mục 4)
- Đọc: memberAssignments, memberAssignmentDetail, memberSubmission trong
  studentReadTransaction. Học viên không truy vấn bảng M05 trực tiếp, RLS trả rỗng.
- Ghi: trong memberTransaction, bọc withM05Errors, đúng thứ tự lockMemberAssignment →
  canSubmit → openMemberDraft / saveMemberDraft / detachMemberFile / submitMemberDraft.
- Tải và mở tệp: route /api/m05/me/uploads/** và /api/m05/me/files/[assetId] đã xong,
  guard và hook đã đăng ký. Giao diện chỉ dùng FileUploader với purpose SUBMISSION_FILE,
  context { membershipId, assignmentId }. Phải mở nháp trước khi cho chọn tệp.
- Giáo viên: lockTarget, recordM05, readM05Settings, signalAssignment.
- Link: features/m05/shared/links.ts. Ghi âm: features/m05/shared/recording.ts.
- Khi trang chạy được: thêm href cho navAssignments ở portals/navigation/student.ts, bỏ
  cờ coming của tab bai-tap ở m03/student/student-class-tabs.tsx. Chưa đụng tab ket-qua.
- Claude làm phần bài tập trong tab Chương trình, cả phía học viên.

LÀM
1. Service backend/services/src/m05/submissions và API theo bảng sở hữu file:
   - tạo và tự lưu nháp bài làm (văn bản thuần ≤20.000 ký tự, ≤5 liên kết https)
   - gắn/gỡ tệp bài nộp: ≤5 tệp, ≤50 MB/tệp, tổng ≤150 MB (giới hạn đọc từ cấu hình)
   - nộp, thay bài trước hạn (≤20 lần), nộp muộn một lần khi được phép
   - giáo viên gia hạn riêng, yêu cầu nộp lại, hủy yêu cầu nộp lại
   Nộp là một transaction khóa bài nộp. Tệp chưa sẵn sàng thì không nộp; bài cũ vẫn còn
   hiệu lực khi bài mới lỗi. Đã trả kết quả thì không tự thay được (Q04).
2. Giao diện học viên:
   - menu Bài tập /hocvien/bai-tap và tab Bài tập trong lớp, dùng cùng một danh sách
   - trang bài /hocvien/bai-tap/[assignmentId]: đề, bài làm, nộp, lịch sử lần nộp
   - ghi âm bằng MediaRecorder, tối đa 10 phút, nghe lại trước khi dùng (Q05)
3. Hộp thoại cho giáo viên ở features/m05/submissions để trang bài của giáo viên (nhánh
   của Claude) gọi. Giữ đúng tên và props, mỗi tệp một component:
   - extend-due-dialog.tsx: ExtendDueDialog { assignmentId, targets: { id, studentName,
     dueAt }[], timeZone, open, onOpenChange, onDone } — nhận nhiều học viên cùng lúc
   - resubmit-dialog.tsx: ResubmitDialog { targetId, studentName, timeZone, open,
     onOpenChange, onDone }

UI/UX — phần quan trọng nhất, đọc mục 5.1 của phân công trước khi vẽ màn
Người dùng là học viên, nhiều em nhỏ tuổi, dùng điện thoại. Làm màn 375 px trước.
- Danh sách: ba chip Cần làm / Đã nộp / Đã có kết quả, kèm số lượng. Mỗi bài một thẻ gọn:
  tên bài, lớp, hạn bằng chữ dễ hiểu ("Còn 3 giờ", "Hạn 23:59 thứ Ba"), một nhãn trạng
  thái. Bài gần hạn nhất lên đầu. "Cần nộp lại" phải nổi bật nhất. Bài không hạn ghi
  "Không giới hạn thời gian", không bao giờ ghi quá hạn. Cả thẻ bấm được.
- Trang bài trên điện thoại theo thứ tự: tên bài và hạn → đề → bài làm → nút Nộp bài dính
  đáy. Đề dài thì thu gọn được. Trên desktop: đề bên trái, bài làm bên phải.
- Bài làm: một ô viết lớn tự giãn. Dưới ô là một hàng ba nút Thêm tệp / Ghi âm / Thêm liên
  kết; chỉ hiện hình thức giáo viên cho phép. Không bày sẵn ba khung trống.
- Luôn thấy "Đã lưu nháp 10:42 · Giáo viên chưa thấy bản nháp". Mất mạng phải nói rõ bài
  vẫn còn trên máy.
- Tệp đang tải: thanh tiến trình trên từng tệp, hủy và thử lại được. Tệp bị từ chối: lý do
  dễ hiểu ngay tại tệp đó, không chỉ toast.
- Ghi âm: nút tròn lớn, đồng hồ đếm, thanh mức âm, Dừng, nghe lại, Ghi lại / Dùng bản này.
  Chưa cấp quyền micro hoặc máy không hỗ trợ: hướng dẫn ngắn và gợi ý tải tệp lên. Rời
  trang khi chưa tải xong: cảnh báo.
- Nút Nộp bài bị khóa phải nói lý do cạnh nút ("Đang tải 1 tệp", "Chưa có nội dung").
- Hộp xác nhận nộp nói rõ giờ nộp và còn thay được tới khi nào; nộp muộn phải cảnh báo
  không thay được nữa. Nộp xong: màn xác nhận vui với Pinky (celebrate), hiện giờ nộp và
  những gì đã nộp.
- Không thay được bài: nói vì sao và phải làm gì tiếp.
- Đủ vi/en/zh-CN, Sáng/Tối; thử tên bài dài, tên tệp tiếng Trung dài, 5 tệp, đề rất dài.

TEST
- Unit: luật hiển thị hạn, trạng thái nút Nộp, ghi âm (mock MediaRecorder).
- Integration PostgreSQL/RustFS thật: nộp, thay, muộn, nộp lại, gia hạn, hết quota, học viên
  khác → 404, membership PAUSED, workspace khóa; race 15.2 mục 1, 2, 3, 9, 11 lặp ≥20 lần.
- E2E desktop và mobile: làm nháp → tải tệp → nộp → thay; axe.

KHÔNG LÀM
- Không sửa schema, migration, file nền hay phần của Claude. Cần đổi thì ghi mục "Yêu cầu"
  trong docs/02-tong-quan/m05-nhat-ky-codex.md và làm phần khác.
- Không thêm dependency, không HTML/rich text, không tự đặt quy tắc nghiệp vụ mới.
- Không tự merge PR.

XONG KHI
pnpm lint, typecheck, format:check, test, build, test:integration và E2E của phần mình đạt;
đã tự mở từng màn ở 375/768/1280 px, Sáng/Tối, vi/zh-CN và sửa hết lỗi nhìn thấy; PR vào dev
có ảnh chụp, mã SRS, test đã chạy/chưa chạy, chỗ lệch thiết kế. Báo cáo bằng tiếng Việt.
```

### 8.2 `feat/m05-grading` — dán khi `feat/m05-assignments` đã vào `dev`

```text
Bạn làm phần "Chấm điểm và kết quả" (M05-04, M05-07) trong repo QLLH.

Trước tiên kiểm tra PR feat/m05-submissions và feat/m05-assignments đã merge vào dev. Nếu
chưa, dừng và báo lại.

ĐỌC TRƯỚC
1. AGENTS.md, docs/01-phan-tich/quy-tac-luu-tru-v1.md
2. docs/02-tong-quan/m05-phan-cong.md — đọc hết, gồm mục 5.1
3. docs/02-tong-quan/m05-thiet-ke-chi-tiet.md — nhất là 5.4, 7.3, 8.10–8.12, 8.14, 8.15,
   12.3–12.5, 12.8, 13, 15 và Q01–Q15 ở mục 18
4. docs/adr/0011, 0012, 0013
5. docs/02-tong-quan/m05-nhat-ky-claude.md — mục "Đề bài": thứ tự khóa và cờ giao diện

CHUẨN BỊ
- git worktree add ../QLLH-m05-grading -b feat/m05-grading origin/dev
- Môi trường như mục 2 của phân công (cổng 3100, không worker, không reset, không seed).

LÀM
1. Service backend/services/src/m05/grading và API:
   - chấm nháp tự lưu theo 3 chế độ Điểm số / Đạt–Chưa đạt / Chỉ nhận xét; chặn vượt thang
   - ghi chú riêng của giáo viên; tệp chữa ≤5 tệp, ≤50 MB/tệp
   - trả từng bài, trả hàng loạt (báo kết quả từng mục), sửa kết quả đã trả có lý do
   - học viên đề nghị xem lại trong 7 ngày; giáo viên giữ hoặc sửa kết quả
   - đánh giá tổng kết nhập tay; thống kê theo bài; xuất CSV chống chèn công thức
   Điểm chính thức lấy từ officialGrade của nền. Nháp không bao giờ tới học viên.
2. Giao diện giáo viên: menu Chấm bài /giaovien/cham-bai, màn chấm, chế độ Bảng điểm trong
   tab Bài tập của lớp (?tab=bai-tap&xem=bang-diem), ô Bài tập trong tab Nhận xét, tab Bài
   tập/kết quả ở hồ sơ học viên.
   Chỗ nối đã có sẵn: đổi GRADING_ENABLED thành true ở features/m05/shared/links.ts thì nút
   Chấm/Xem ở tab Bài nộp, lối vào Chấm bài ở trang Bài tập và nút chọn Bảng điểm tự hiện.
   Đây là dòng duy nhất được sửa trong file nền.
3. Giao diện học viên: phần Kết quả trên trang bài, menu Kết quả /hocvien/ket-qua, tab Kết
   quả trong lớp.

UI/UX — phần quan trọng nhất, đọc mục 5.1 của phân công trước khi vẽ màn
Mục tiêu: giáo viên chấm liền 20 bài mà không phải quay lại danh sách.
- Danh sách chờ chấm: gom theo bài, mỗi bài một hàng có "Cần chấm 8 · Đã trả 12/20" và một
  nút Chấm. Bài có đề nghị xem lại lên đầu.
- Màn chấm desktop hai cột: trái là bài làm (rộng hơn), phải là khung chấm cố định. Trên
  cùng: tên học viên, "3/20", nút trước/sau. Đề thu gọn sẵn. Ảnh, PDF, Word, âm thanh, video
  xem ngay tại chỗ bằng FilePreview, không bắt tải về.
- Khung chấm chỉ có thứ cần: ô điểm lớn có "/10" (hoặc hai nút Đạt/Chưa đạt), ô nhận xét,
  nút Thêm tệp chữa. Ghi chú riêng thu gọn, nền khác màu, có khóa và câu "Học viên không
  bao giờ thấy phần này".
- Hai cách đi tiếp, không nhầm được: nút chính "Trả kết quả và chấm bài tiếp theo"; nút phụ
  "Để sau" giữ nháp. Phím tắt J/K chuyển học viên, không cướp phím khi đang gõ.
- Nhập 11/10: báo ngay dưới ô điểm, không đợi bấm nút.
- Mobile: hai phần Bài làm / Chấm chuyển bằng nút gạt, nút chính dính đáy, ô điểm mở bàn
  phím số.
- Trả hàng loạt: hộp thoại nêu "Trả 12 bài · Bỏ qua 2 bài" và lý do từng bài bỏ qua.
- Bảng điểm: cột học viên và hàng tên bài dính khi cuộn; ô ngắn "8/10", "Đạt", hoặc nhãn
  trạng thái; bấm ô mở màn chấm. Không trung bình, tổng, xếp hạng; chưa nộp không hiện 0.
  Mobile: chọn một học viên rồi xem danh sách bài của học viên đó. Phong cách giống tab
  Điểm danh.
- Kết quả phía học viên: điểm hoặc Đạt hiện lớn, rồi nhận xét, tệp chữa; lịch sử thu gọn.
  Giọng khích lệ, không dùng màu đỏ báo lỗi cho điểm thấp. "Đề nghị xem lại" là nút phụ, có
  hạn còn lại.
- Đủ vi/en/zh-CN, Sáng/Tối; thử 30 học viên × 20 bài, tên dài, thang 10 và 100 lẫn nhau.

TEST
- Unit: ba chế độ chấm, CSV, hiển thị ô bảng điểm.
- Integration thật: 11/10 bị chặn; 6 cũ → nộp lại nháp 9 → chính thức vẫn 6 → trả → 9; ghi
  chú riêng và nháp không có trong mọi DTO học viên; giáo viên/học viên khác → 404; lớp đã
  kết thúc vẫn chấm được; race 15.2 mục 6, 7, 8 lặp ≥20 lần.
- E2E desktop và mobile: chấm → trả → học viên xem → đề nghị xem lại → sửa; axe.

KHÔNG LÀM
- Không sửa schema, migration, file nền hay phần của Claude; cần đổi thì ghi "Yêu cầu" trong
  docs/02-tong-quan/m05-nhat-ky-codex.md.
- Không đưa điểm bài tập vào tab Tiến độ. Không thêm dependency. Không tự merge PR.

XONG KHI
Như nhánh trước: mọi lệnh kiểm tra đạt, đã tự mở từng màn ở 375/768/1280 px, Sáng/Tối,
vi/zh-CN; PR vào dev có ảnh chụp, mã SRS, test đã chạy/chưa chạy, chỗ lệch thiết kế. Báo cáo
bằng tiếng Việt.
```

### 8.3 `chore/m05-acceptance-grading`

Viết khi bốn nhánh chức năng đã vào `dev`, dựa trên khoảng trống bằng chứng thực tế lúc đó (như mục 9.4 của [phân công M04](m04-phan-cong.md)).
