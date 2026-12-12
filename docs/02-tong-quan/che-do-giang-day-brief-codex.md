# Brief giao Codex — Chế độ giảng dạy theo buổi

Nhánh: `feat/m04-teaching-mode`. Làm theo [thiết kế chi tiết](che-do-giang-day-thiet-ke.md) và [ADR 0014](../adr/0014-che-do-giang-day.md). Có mâu thuẫn thì thiết kế thắng; chỗ không rõ thì chọn cách đơn giản nhất và ghi lại trong báo cáo.

## 0. Đọc trước khi viết mã

1. `AGENTS.md`, `frontend/AGENTS.md` (Next.js 16 khác bản bạn biết: đọc tài liệu trong `node_modules/next/dist/docs/` trước khi dùng API của Next).
2. Thiết kế, ADR 0014, và mục 0 của `m04-nhan-xet-chuong-trinh-thiet-ke.md` ("mỗi việc một nơi").
3. Mã mẫu, đọc trọn từng file:
   - `frontend/src/features/m04/feedback/class-feedback-tab.tsx` — cách ghép `useAttendanceEditing` + `useFeedbackDrafts` + realtime. **Mẫu chính.**
   - `frontend/src/features/m04/feedback/student-feedback-editor.tsx`, `use-feedback-drafts.ts`
   - `frontend/src/features/m03/attendance/grid/use-attendance-editing.ts`, `grid-logic.ts`
   - `frontend/src/features/m04/program/lesson-plan-editor.tsx`, `plan-view.tsx`
   - `frontend/src/features/m03/schedule/lesson-detail-dialog.tsx` (popup sẽ bỏ), `lesson-actions.tsx`, `teacher-schedule-screen.tsx`, `schedule-week.tsx`

## 1. Không được làm

- Không viết lại logic ghi điểm danh, nhận xét, giáo án. Không gọi thẳng API ghi của ba việc này từ `features/teaching`; đi qua hook có sẵn.
- Không thêm route API, migration, service, dependency. Không sửa gì trong `backend/`.
- Không đổi hành vi các tab của lớp và cổng học viên.
- Không dùng `any`, không tắt luật eslint, không bỏ test đang có để cho qua.
- Không chạy git commit, push, đổi nhánh. Không tạo `.env`.
- Không thêm chữ giao diện viết thẳng trong mã: mọi chữ nằm ở `frontend/i18n/src/teaching.ts`, đủ vi/en/zh-CN, tiền tố `teach`. Có khóa sẵn đúng nghĩa thì dùng lại.

## 2. Giao diện và trải nghiệm — phần bị chấm kỹ nhất

Chủ dự án đã từng phải làm lại toàn bộ một màn vì rối và không thống nhất. Giáo viên dùng trang này **khi đang đứng lớp**, thường trên điện thoại, tay bận. Mỗi quyết định hỏi: "đang giảng bài thì liếc có hiểu, chạm có trúng không?"

**Dùng đúng cái có sẵn.** `Button`, `Sheet`, `DropdownMenu`, `AlertDialog` từ `@qllh/ui`; `BackButton`, `DataPanel`, `EmptyState` từ `portals/shared`; `MascotNotice`, `MascotLoader`; `StatusSegment`, `MARK_STYLE`, `RatingPicker`, `FeedbackStateBadge`, `LessonStatusBadge`. Không tự chế nút, thẻ hay màu mới. Màu nhấn là `primary`; màu trạng thái lấy từ `MARK_STYLE`, `RATING_STYLE`.

**Gọn.**

- Mỗi lúc chỉ **một** nút tô màu chính trên toàn trang. Nút Lưu điểm danh là nút viền.
- Hai cột là hai vùng phẳng. Không đặt thẻ trong thẻ: một dòng học viên là một dòng có vạch ngăn, không phải một thẻ bo viền.
- Không lặp thông tin: tên lớp, giờ, trạng thái chỉ ở đầu trang.
- Phần chưa có nội dung thì một câu ngắn và một nút, không chiếm khung lớn. Không để cột phải là ba hộp trống chồng nhau.
- Không thêm đoạn giải thích dài dòng. Không câu nào có chữ "nháp", "đồng bộ", "phiên bản", "roster", "API" nếu nói được bằng chữ thường.

**Chạm được.** Vùng bấm cao tối thiểu 44px trên điện thoại. Hai nút dễ nhầm không đứng sát nhau. Nút ghi tên việc ("Kết thúc buổi", "Lưu điểm danh"), không ghi "OK", "Lưu". Hộp xác nhận ghi rõ điều sẽ xảy ra với học viên.

**Phản hồi ngay.** Chạm trạng thái là đổi ngay, không chờ mạng. Nút đang chạy hiện đang chạy và không bấm được hai lần. Không nhảy bố cục khi dữ liệu về: dùng khung chờ đúng kích thước.

**Đủ trạng thái.** Đang tải, lỗi (có nút thử lại), rỗng, chỉ xem, mất mạng. Một phần lỗi (ví dụ giáo án) không được làm hỏng cả trang.

**Đủ màn hình.** 375px, 768px, 1280px, 1440px không tràn ngang, kể cả tên học viên dài và tiếng Anh. Sáng và Tối. Thanh dính đáy chừa `env(safe-area-inset-bottom)` và không che dòng cuối hay khay tải lên.

**Tiếp cận.** Dùng phím đi được hết; Sheet và hộp thoại trả tiêu điểm về nút đã mở; biểu tượng đứng một mình có `aria-label`; trạng thái không chỉ phân biệt bằng màu; tôn trọng giảm chuyển động.

**Tiếng Việt** tự nhiên, ngắn, đúng dấu. Tiếng Anh và tiếng Trung giản thể dịch đúng nghĩa, không để sót tiếng Việt.

## 3. Lượt A — Trang buổi và lối vào

1. **Tách phần dùng chung** (mục 2 của thiết kế): `attendance-row.tsx`, hook lưu điểm danh rồi gửi nhận xét, `RatingPicker` dạng gọn, `LessonPlanPanel` có `embedded` (ẩn nút buổi trước/sau, thanh nổi ở màn hẹp và khối Tài liệu). Hành vi màn cũ giữ nguyên.
2. **`frontend/src/features/teaching/`:** `links.ts` (`lessonHref`, `isLessonPage`), `teaching-logic.ts` (hàm thuần, có test), `lesson-teaching-screen.tsx`, `teaching-header.tsx`, `student-roster.tsx`, `plan-panel.tsx`. Mỗi file một việc, dưới khoảng 400 dòng.
3. **Trang** `frontend/src/app/(portals)/giaovien/(shell)/buoi-hoc/[lessonId]/page.tsx` với `PortalGuard` và `teacherEntityTitle`.
4. **Điều hướng:** `/giaovien/buoi-hoc/…` sáng mục Lịch dạy ở menu và tiêu đề; ẩn `PortalTabBar` ở trang này; kiểm khay tải lên không đè thanh 3 nút.
5. **Lối vào** (mục 7 của thiết kế). Thẻ lịch có `href` đang dùng `<a>` gây tải lại cả trang: đổi sang `Link` của Next. `useCalendar` dùng chung với cổng học viên: cho nhận trạng thái ban đầu và báo thay đổi, việc đọc/ghi URL chỉ ở Lịch dạy. Giá trị lạ trên URL thì bỏ qua.
6. **Xóa** `lesson-detail-dialog.tsx` và khóa i18n chỉ popup dùng.
7. Nút **Kết thúc buổi** ở lượt này mở đúng hộp "đánh dấu đã dạy" có sẵn (`useLessonActions` → `complete`). Lượt B thay bằng hộp gộp.
8. **Test:** hàm thuần trong `teaching-logic.ts`, đọc/ghi URL lịch, `lessonHref`. Sửa test cũ chỉ khi hành vi đổi theo thiết kế.

Cạm bẫy đã biết:

- `useAttendanceEditing` và `useFeedbackDrafts` giữ nháp trong component: mỗi hook chỉ gọi **một lần** trên trang, đặt ở component cha, không đặt trong Sheet hay nút màn hẹp.
- Trạng thái "đã mở" do máy chủ tính (`GridLesson.state`, `board.lesson.open`). Khi đồng hồ qua giờ bắt đầu phải tải lại cả hai, không tự đoán ở client.
- `useLiveRefresh` phải tắt khi còn thay đổi chưa lên máy chủ, như tab Nhận xét.
- API ma trận không trả buổi nháp: `lessonIndex` có thể là -1.
- Sau khi sửa, hủy, công bố buổi: tải lại cả buổi, ma trận, bảng nhận xét và giáo án.
- `LessonPlanPanel` cần danh sách buổi của lớp cho "Sao chép từ buổi khác" (`GET /api/m04/classes/[id]/program`): chỉ tải khi mở Sheet.

## 4. Lượt B — Kết thúc buổi, dấu tích bước, kiểm thử

1. `use-finish-lesson.ts` và `finish-lesson-dialog.tsx` theo mục 4 của thiết kế. Phần quyết định "còn bước nào phải chạy" là hàm thuần có test.
2. Dấu tích bước theo mục 5.
3. Test unit: lỗi ở từng bước rồi thử lại không gửi trùng; lệch phiên bản; xung đột khóa nút; kết thúc sớm; lớp không có học viên.
4. E2E `tests/e2e/teaching-mode.spec.ts` cho TM-01 đến TM-09, theo mẫu `m04-multi-device.spec.ts`. Sửa `m04-lesson-documents.spec.ts` và test khác còn mở popup.

## 5. Trước khi báo xong mỗi lượt

Chạy `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format:check` và sửa hết lỗi. Môi trường không có database và mạng: không chạy được integration, E2E hay trình duyệt thì ghi rõ, **không viết là đã kiểm**.

Báo cáo cuối bằng tiếng Việt: file đã đổi, việc chưa làm, chỗ làm khác thiết kế và lý do, kết quả từng lệnh.
