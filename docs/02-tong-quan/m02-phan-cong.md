# M02 — Phân công và quy ước chung

Ngày 09/12/2026. M02 do hai agent làm song song trên cùng một nền. Tài liệu này là **luật chung**: cả hai phải đọc trước khi code và giữ đúng trong suốt M02. Khi tài liệu này mâu thuẫn với thói quen riêng, tài liệu này thắng; khi mâu thuẫn với thiết kế/ADR, thiết kế/ADR thắng.

Nguồn bắt buộc, theo thứ tự ưu tiên:

1. `AGENTS.md` (quy ước dự án) và [quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md) khi chạm tệp/ảnh.
2. [ADR 0004](../adr/0004-m02-admissions-capacity.md) và [thiết kế chi tiết M02](m02-thiet-ke-chi-tiet.md) (Accepted; Q01–Q12 áp dụng theo phương án đề xuất).
3. Tài liệu này.
4. Mã M01 hiện có làm mẫu phong cách (service, route, UI, test).

## 1. Chia việc

| Phần                        | Người làm | Nhánh                 | Backlog                        | Phạm vi                                                                                                                                                                                                                                                                                                                                         |
| --------------------------- | --------- | --------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nền chung                   | Claude    | `feat/m02-foundation` | M02-00, M02-01                 | Schema + migration `202612100001_m02_foundation`, `backend/domain/src/m02.ts`, `backend/services/src/m02/shared/*`, ngữ cảnh RLS, i18n dùng chung, stub điểm ghép, fixture test. **Đã xong** — commit đầu của nhánh.                                                                                                                            |
| Khóa học, lớp học, vòng đời | **Codex** | `feat/m02-classrooms` | M02-02, M02-07                 | Service + API + UI giáo viên cho khóa học, lớp học (tạo/sửa/kích hoạt/nhân bản/đổi khóa/sức chứa/xóa/ảnh/ghi chú), danh sách tìm/lọc/sắp xếp, chi tiết lớp (khung 11 tab; mở Tổng quan, Học viên, Cài đặt lớp), kết thúc/mở lại/lưu trữ/khôi phục + đăng ký hiệu ứng hoàn thành, thống kê lớp, xuất CSV học viên.                               |
| Tuyển sinh, lời mời         | Claude    | `feat/m02-admissions` | M02-03, M02-04, M02-05, M02-06 | Cài đặt tuyển sinh + form version, trang công khai, đơn (gửi/xác minh/xem/sửa/rút), duyệt/từ chối/waitlist/bulk, lời mời (phát hành/gửi lại/thu hồi/phát hành lại/hàng loạt), mở lời mời + tạo Student, nhận/từ chối (tạo WorkspaceStudent/Membership/Receivable), cổng học viên, worker email/sweeper/nhắc/dọn, Notification, menu Tuyển sinh. |
| Nghiệm thu                  | Claude    | `feat/m02-acceptance` | M02-08                         | Sau khi hai nhánh vào `dev`: AT-009–013, E2E chéo, cập nhật trạng thái.                                                                                                                                                                                                                                                                         |

## 2. Nhánh, worktree, môi trường local

- Cả hai nhánh tạo từ **commit nền của `feat/m02-foundation`**, không từ `dev` trực tiếp. Tên nhánh đúng như bảng trên; không thêm tiền tố tên công cụ.
- Codex làm trong **git worktree riêng**: `git worktree add ../QLLH-m02-classrooms -b feat/m02-classrooms feat/m02-foundation`. Không checkout/sửa thư mục `QLLH` gốc (Claude đang làm ở đó).
- Worktree mới chưa có env: sao chép `backend/.env` và `frontend/.env` từ thư mục gốc (không commit env). Cần `DATA_ENCRYPTION_KEY` trong `backend/.env` (mẫu ở `backend/.env.example`).
- Dùng chung PostgreSQL/RustFS/Mailpit local (`bash scripts/compose.sh` ở thư mục gốc). Migration nền đã áp lên database `qllh`. **Không** chạy `prisma migrate reset`, không xóa dữ liệu ngoài fixture của chính test mình.
- Cổng dev: Claude `3000`, Codex `3100` (`pnpm --filter @qllh/web exec next dev --port 3100`; E2E dùng `E2E_PORT=3100`). Chỉ **một** worker pg-boss chạy (của Claude, thư mục gốc); Codex không chạy `pnpm dev` toàn bộ, chỉ web.
- Mỗi nhánh vào `dev` qua PR riêng. Thứ tự gộp: nền → classrooms → admissions (admissions rebase lên `dev` sau khi classrooms vào). Không force-push nhánh của người kia; không merge nhánh của người kia vào nhánh mình.

## 3. Quyền sở hữu file

Quy tắc: **chỉ sửa file thuộc phần mình**. Cần đổi file của phần khác hoặc của nền → ghi yêu cầu (mục 7), không tự sửa.

| Vùng                                                       | Nền (Claude)                                                                                          | Codex (classrooms)                                                                        | Claude (admissions)                                                                                                                                                         |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma schema, migration                                   | Toàn bộ phần M02 của `schema.prisma`, migration `202612100001`                                        | Không sửa. Nếu thật cần cột/index: đề xuất (mục 7)                                        | Migration bổ sung tiền tố `2026121003xx_m02_admissions_*` nếu cần                                                                                                           |
| `backend/domain/src/m02.ts`                                | Sở hữu                                                                                                | Chỉ đọc                                                                                   | Chỉ đọc                                                                                                                                                                     |
| `backend/domain/src/m02-classrooms.ts`                     |                                                                                                       | Tạo nếu cần schema/DTO riêng                                                              |                                                                                                                                                                             |
| `backend/domain/src/m02-admissions.ts`                     |                                                                                                       |                                                                                           | Tạo nếu cần                                                                                                                                                                 |
| `backend/services/src/m02/shared/*`                        | Sở hữu (coordinator, mã, occupancy, registry, crypto, errors, events, settings)                       | Chỉ dùng                                                                                  | Chỉ dùng                                                                                                                                                                    |
| `backend/services/src/m02/classrooms/**`                   |                                                                                                       | Sở hữu                                                                                    |                                                                                                                                                                             |
| `backend/services/src/m02/admissions/**`, `invitations/**` |                                                                                                       |                                                                                           | Sở hữu                                                                                                                                                                      |
| `backend/services/src/m02/index.ts`                        | Tạo sẵn                                                                                               | Thêm đúng **một dòng** `export * from "./classrooms/index";`                              | Thêm đúng một dòng cho admissions/invitations                                                                                                                               |
| `backend/database/src/index.ts`                            | Sở hữu (`m02ContextTransaction`, `studentTransaction`)                                                | Không sửa                                                                                 | Không sửa                                                                                                                                                                   |
| `backend/src/index.ts` (worker)                            |                                                                                                       | Không sửa                                                                                 | Sở hữu phần M02                                                                                                                                                             |
| API `frontend/src/app/api/m02/`                            |                                                                                                       | `courses/**`; `classes/route.ts`; `classes/[classId]/` trừ các thư mục con ở cột bên phải | `classes/[classId]/{admission,form-versions,waitlist,invitations}/**`; `applications/**`; `invitations/**`; `public/**`; `invitation-links/**`; `me/**`; `notifications/**` |
| Trang giáo viên                                            |                                                                                                       | `app/(portals)/giaovien/khoa-hoc/**`, `giaovien/lop-hoc/**`                               | `app/(portals)/giaovien/tuyen-sinh/**`, `giaovien/loi-moi/**`                                                                                                               |
| Trang học viên/công khai                                   |                                                                                                       |                                                                                           | `app/(portals)/hocvien/**` (phần M02), `app/(public)/**`, `app/don-dang-ky/**`, `app/loi-moi/**`                                                                            |
| Feature UI                                                 | `features/m02/README.md`, stub `features/m02/admissions/class-admission-tab.tsx`                      | `features/m02/classrooms/**`                                                              | `features/m02/admissions/**` (gồm thay stub)                                                                                                                                |
| Menu                                                       |                                                                                                       | `features/portals/navigation/teacher.ts`: chỉ mục **Khóa học**, **Lớp học**               | `teacher.ts`: mục **Đơn đăng ký**, **Lời mời và danh sách chờ**; `student.ts` (Lớp của tôi, Đơn và lời mời)                                                                 |
| i18n                                                       | `frontend/i18n/src/m02-shared.ts` (mã lỗi `err_*`, nhãn trạng thái `m02*`), phần gộp trong `index.ts` | `frontend/i18n/src/m02-classrooms.ts`, khóa bắt đầu `m02Classrooms`                       | `frontend/i18n/src/m02-admissions.ts`, khóa bắt đầu `m02Admissions`                                                                                                         |
| Test                                                       | `tests/unit/m02.test.ts`, `tests/integration/m02-foundation.test.ts`, `tests/support/m02-fixtures.ts` | `tests/{unit,integration,e2e}/m02-classrooms*.{test,spec}.ts`                             | `tests/{unit,integration,e2e}/m02-admissions*`, `m02-invitations*`                                                                                                          |
| Tài liệu                                                   | Thiết kế M02, ADR 0004, tài liệu này, `docs/02-tong-quan/README.md`                                   | `docs/02-tong-quan/m02-nhat-ky-classrooms.md` (nhật ký + câu hỏi)                         | `docs/02-tong-quan/m02-nhat-ky-admissions.md`                                                                                                                               |

Hai file dễ đụng nhau là `teacher.ts` và `m02/index.ts`: mỗi bên chỉ sửa đúng dòng của mình để git tự gộp được.

## 4. Hợp đồng giữa hai phần

- **Điểm ghép UI:** trang chi tiết lớp (Codex) render tab `?tab=tuyen-sinh` bằng `ClassAdmissionTab` từ `@/features/m02/admissions/class-admission-tab` với props `{ classId: string; readOnly: boolean }`. Codex **không** tự làm nội dung tab Tuyển sinh/Lời mời; Claude giữ nguyên chữ ký props.
- **Tổng quan lớp** (Codex) đọc số liệu tuyển sinh thẳng từ bảng (đơn `PENDING`, hold còn hạn, waitlist `WAITING`) bằng truy vấn chỉ-đọc trong `teacherTransaction`; không gọi service admissions.
- **Học viên lớp** (Codex) chỉ **đọc** `Membership`/`WorkspaceStudent`. Mọi ghi `SeatHold`, `Membership`, `WorkspaceStudent`, `Receivable` là của Claude và chỉ đi qua coordinator (ADR 0004).
- **Sức chứa/kích hoạt/kết thúc/mở lại lớp** (Codex) bắt buộc chạy trong `withCapacityLock` và dùng `classOccupancy`/`assertSeatAvailable` từ `m02/shared`; không tự viết `FOR UPDATE`.
- **Kết thúc lớp** (Codex): hủy lời mời `PENDING`, nhả hold, chuyển đơn mở sang `CANCELLED` trong cùng transaction (thiết kế mục 8.7) bằng update trực tiếp có điều kiện trạng thái + audit/outbox `M02_EVENTS`; Claude lo email thông báo hủy bằng cách tiêu thụ sự kiện `m02.class.completed`.
- **Hiệu ứng hoàn thành:** Codex đăng ký hiệu ứng tối thiểu `m02.membership-snapshot` bằng `registerCompletionEffect` trong `services/src/m02/classrooms/`; chạy hiệu ứng bằng `runCompletionEffects`/`runReopenEffects`.
- **Sự kiện:** chỉ dùng tên trong `M02_EVENTS` (`services/src/m02/shared/events.ts`). Cần tên mới → đề xuất (mục 7).

## 5. Quy ước code (cả hai bên)

Backend:

- Service ký hiệu `(actor: M02Actor, rawInput: unknown)`; parse bằng Zod schema trong `@qllh/domain` (`courseInputSchema`, `classInputSchema`, …) ngay đầu hàm. Không nhận `workspaceId` từ client: dùng `teacherTransaction(actor, { write }, ({ tx, workspaceId }) => …)`.
- Ghi dữ liệu: `write: true` (chặn `WORKSPACE_LOCKED`); kiểm tra `expectedVersion` bằng `assertExpectedVersion`; tăng `version` mỗi lần sửa.
- Mỗi thay đổi nghiệp vụ ghi `writeAudit` + `writeOutbox` (từ `m01/shared`) **trong cùng transaction**, `action`/`type` lấy từ `M02_EVENTS`, `dedupeKey` ổn định (`<event>:<id>:<version>`). Không đưa token, ghi chú riêng, lý do nội bộ, link họp vào outbox/log.
- Lỗi nghiệp vụ: `throw m02Error("CODE")` với mã trong `m02ErrorCodes`; lỗi unique: bắt rồi `mapM02UniqueViolation(error) ?? error`. Mã mới phải thêm vào `m02ErrorCodes` + `m02-shared.ts` (qua mục 7).
- Mã hiển thị: `nextCode(tx, workspaceId, "KH" | "L" | …)`. Tên: lưu `normalizedName = normalizeName(name)`, `searchText = toSearchText(...)`.
- Tiền VND: vào là chuỗi số nguyên (`vndAmountSchema`) → `BigInt`; ra JSON là chuỗi (`jsonResponse` tự đổi BigInt). Ngày lịch `YYYY-MM-DD` (cột `@db.Date`); thời điểm ISO 8601 có offset.
- Giờ quyết định nghiệp vụ lấy từ DB (`lock.now` hoặc `dbNow(tx)`), không `new Date()` cho hạn/hết hạn.
- Link học online: `encryptField`/`decryptField`; DTO giáo viên trả bản giải mã, DTO học viên/công khai không có link ở M02.
- Danh sách: cursor `(sortValue, id)`, `limit` mặc định 20 tối đa 100 (`M02_LIMITS`). CSV: UTF-8 BOM, escape tiền tố `'` cho ô bắt đầu `= + - @`, audit thao tác xuất.
- Không thêm dependency mới. Không seed. Không đổi M01 ngoài các điểm đã liệt kê.

Route API (`frontend/src/app/api/m02/...`):

```ts
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const body = await readJson(request);
    return jsonResponse(
      { data: await createCourse(actor, body) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
```

Route mỏng: xác thực actor → đọc JSON → gọi service → `jsonResponse({ data })`; lỗi qua `m01ErrorResponse` (envelope `{ error: { code, messageKey, details } }`). Không logic nghiệp vụ trong route.

UI:

- Dùng component sẵn có (`features/portals/shared/*`: `PageHeader`, `DataPanel`, `FilterBar`, `ListPagination`, `StatusBadge`, `SectionTabs`, `ActionDialog`; `@qllh/ui/components/*`), `apiRequest` + `useErrorText` (`lib/api-client.ts`) để hiện lỗi theo `err_<CODE>`.
- Không chuỗi cứng: mọi chữ qua `useTranslations()`; khóa mới chỉ trong file i18n của phần mình, đủ `vi`/`en`/`zh-CN` (test `tests/unit/domain.test.ts` bắt thiếu/trùng khóa).
- Màu theo token theme (Sáng/Tối/Theo thiết bị), không mã màu cứng; có trạng thái tải/rỗng/lỗi; mobile + desktop; thao tác nguy hiểm dùng dialog xác nhận.
- Trang giáo viên mới là route tĩnh dưới `giaovien/` (ưu tiên hơn `[section]`); đổi mục menu tương ứng từ “Sắp có” sang có `href`.

Test:

- Unit cho quy tắc thuần; integration với PostgreSQL thật cho RLS, race (thiết kế mục 15.2) và luồng service. Fixture sinh ngẫu nhiên theo `suffix`, dọn bằng `cleanupFixtures` (đã gồm `cleanupM02`). Không dữ liệu thật.
- Trước khi bàn giao: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm build`, và `pnpm test:integration` cho file của mình; ghi rõ test chưa chạy.

Git:

- Commit nhỏ theo slice, Conventional Commits tiếng Anh như lịch sử repo: `feat(m02): …`, `test(m02): …`, `fix(m02): …`. Chú thích code và tài liệu bằng tiếng Việt.
- Không commit env, ảnh test lớn, `test-results/`.

## 6. Định nghĩa xong của mỗi nhánh

- Mọi mã SRS trong phạm vi nhánh có service + API + UI + test, hoặc được ghi “chưa làm, lý do” trong nhật ký.
- Không có đường ghi `SeatHold`/`Membership`/`Receivable` ngoài coordinator.
- Bộ kiểm tra ở mục 5 PASS; PR mô tả phạm vi, test đã chạy/chưa chạy, mã SRS, mọi chỗ lệch thiết kế.

## 7. Trao đổi giữa hai agent

- Mỗi bên ghi nhật ký ở `docs/02-tong-quan/m02-nhat-ky-<phần>.md`: việc đã xong, quyết định nhỏ, **câu hỏi/yêu cầu đổi nền** (mục “Yêu cầu”). Claude đọc nhật ký của Codex trong worktree của Codex và trả lời bằng cách cập nhật nền + ghi lại commit nền mới.
- Khi nền đổi, nhánh tính năng `git rebase feat/m02-foundation` (hoặc merge) — không sửa file nền tại chỗ.
- Câu hỏi về nghiệp vụ chưa có trong thiết kế: dừng phần đó, ghi vào nhật ký, làm phần khác; không tự đặt quy tắc nghiệp vụ mới.

## 8. Giai đoạn 2 — hoàn thiện và nghiệm thu

Bắt đầu sau khi #8, #9, #10 đã vào `dev` (`1a83295`). Giữ nguyên quyền sở hữu file ở mục 3 và quy ước ở mục 5–7. Mỗi bên tạo nhánh mới từ `dev` mới nhất, mở PR riêng vào `dev`, và cập nhật nhật ký của mình.

| Phần                                     | Người làm | Nhánh                            | Backlog        | Phạm vi                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------- | --------- | -------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nghiệm thu khóa học, lớp học             | **Codex** | `feat/m02-classrooms-acceptance` | M02-07, M02-08 | AT-009 đầy đủ (trùng tên theo phạm vi, đổi khóa lớp có đơn bị chặn, xóa lớp có membership bị chặn, clone không mang dữ liệu, kết thúc → không học mới, mở lại chọn từng người, khôi phục lưu trữ về COMPLETED). Phần lớp/khóa của AT-004 (giáo viên B mở ID của A → 404 không payload), AT-036 (XSS ở tên/mô tả lớp và khóa, CSV injection ở CSV học viên). Service `reconcileClassroomUsage(workspaceId)` so `courseCount/classCount` với nguồn (chỉ trả chênh lệch, không tự sửa). Ảnh lớp: thêm test cho `processClassImageAsset` (READY/REJECTED/thay ảnh) chạy thật qua worker sau khi Claude nối queue. Kiểm tra a11y + mobile các màn khóa/lớp.                                                                                                                                                                                                                                                                                                           |
| Worker, thông báo, nghiệm thu tuyển sinh | Claude    | `feat/m02-admissions-acceptance` | M02-06, M02-08 | Nối worker `m02.class.image_uploaded` → queue `m02-class-image` → `processClassImageAsset`. Email/thông báo cho người bị ảnh hưởng khi lớp kết thúc (`m02.class.completed`: lời mời bị thu hồi, đơn bị hủy). Nhắc đơn chờ > 48 giờ và danh sách chờ > 30 ngày (hằng ngày, một thông báo tổng hợp). Job đối soát usage hằng ngày (gọi `reconcileClassroomUsage` của Codex + `studentCount` của tuyển sinh, chỉ log cảnh báo). API `GET /api/m02/notifications`, `POST /api/m02/notifications/read` + chuông/danh sách cho giáo viên và học viên (Q07). Ảnh lớp trên trang công khai khi lớp được công khai. AT-010–013, phần tuyển sinh của AT-004/005/036, AT-035; E2E luồng gửi đơn → xác minh → duyệt → tạo học viên → nhận lời. Cập nhật trạng thái triển khai M02 cuối giai đoạn. Sửa môi trường Docker: web tạo link tải lên `http://storage:9000` mà trình duyệt không mở được — cần endpoint công khai riêng cho presigned URL (theo quy tắc lưu trữ V1). |
| Giao diện khóa học, lớp học              | Claude    | `feat/m02-classrooms-ui`         | M02-07         | **Đang làm, merge trước hai nhánh trên.** Đưa các trang Khóa học/Lớp học vào khung cổng; danh sách dạng thẻ (mặc định) + bảng; trang chi tiết khóa học (`GET /api/m02/courses/[courseId]`, `getCourse`); form tạo/sửa lớp kiểm tra ngay khi nhập, ô tiền VND tự định dạng, ô link tự chuẩn hóa `https://`, nhập số buổi + thứ học để tự tính ngày kết thúc dự kiến (không lưu số buổi); nút quay lại dùng chung biết trang trước (`features/portals/shared/back-navigation.tsx`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Trong lúc `feat/m02-classrooms-ui` chưa vào `dev`, Codex **không sửa** các file: `frontend/src/features/m02/classrooms/*.tsx`, `form-logic.ts`, `frontend/src/app/(portals)/giaovien/{khoa-hoc,lop-hoc}/**`, `frontend/i18n/src/m02-classrooms.ts`, `tests/e2e/m02-classrooms.spec.ts`, `backend/services/src/m02/classrooms/{courses,classes}.ts`, `backend/services/src/m02/shared/completion.ts`, `backend/domain/src/m02.ts` (phần lớp học). Nhánh UI còn thêm migration `202612100401_m02_class_planned_schedule` (lịch dự kiến: thứ học, giờ học, số buổi dự kiến) — migration mới của Codex đặt tên sau mốc này. Việc a11y/mobile của các màn này làm sau khi nhánh đó đã merge (tạo nhánh mới từ `dev`).

Điểm ghép giữa hai phần:

- Codex export `reconcileClassroomUsage(workspaceId): Promise<{ courseCount: { stored: number; actual: number }; classCount: { stored: number; actual: number } }>` từ `backend/services/src/m02/classrooms/`. Claude chỉ gọi hàm này trong job hằng ngày; Codex không sửa `backend/src/index.ts`.
- Test ảnh lớp chạy qua worker cần nhánh của Claude đã nối queue. Nếu Codex xong trước, Codex ghi test đó ở trạng thái `it.todo` và nêu trong nhật ký; Claude bật lại khi hợp nhất.
- `tests/support/*` chỉ Claude sửa. Codex cần fixture mới thì tạo trong file test của mình hoặc ghi vào mục “Yêu cầu” của nhật ký.
- Chuông thông báo nằm ở khung cổng dùng chung (`features/portals/shared/*`); Claude sửa phần đó, Codex không đụng.

Thứ tự merge đề xuất: nhánh nào xong trước thì mở PR trước; nhánh sau merge `dev` vào nhánh mình (không rebase) và chạy lại toàn bộ kiểm tra trước khi đẩy.

## 9. Giai đoạn 3 — hoàn tất phần còn thiếu để đóng M02

Bắt đầu 09/12/2026, sau PR #15 (`00935d0`). Danh sách việc lấy từ [trạng thái triển khai M02](m02-trang-thai-trien-khai.md), mục “Còn mở trước khi đóng M02” (nay là “Quyết định và kiểm thử lần đóng”). **Codex làm cả ba việc**, mỗi việc một nhánh tạo từ `dev` mới nhất, một PR riêng vào `dev`, làm theo thứ tự 9.1 → 9.2 → 9.3 (việc sau tạo nhánh từ `dev` sau khi PR trước đã merge). Quy ước mục 5 và cách ghi nhật ký mục 7 giữ nguyên; Codex ghi nhật ký giai đoạn 3 vào `docs/02-tong-quan/m02-nhat-ky-classrooms.md` (mục mới “Giai đoạn 3”).

Quyền sở hữu file trong giai đoạn 3: Codex được sửa các file liệt kê ở từng việc dưới đây, kể cả file trước đây thuộc phần tuyển sinh. Ngoài danh sách đó vẫn theo mục 3. Cần đổi schema/migration/RLS, `m02/shared/*`, `M02_EVENTS`, `m02ErrorCodes` hoặc `tests/support/*`: **dừng phần đó**, ghi vào mục “Yêu cầu” của nhật ký, chờ chủ dự án/Claude duyệt.

Không thuộc giai đoạn 3 (chờ chủ dự án quyết định, Codex không làm): Y1 cách giữ `studentCount`; mở rộng phạm vi quét đối soát cho workspace chưa từng tuyển sinh; backfill audit lớp cũ thiếu `courseId`.

### 9.1 Màn Tuyển sinh: tab Tổng quan và Lịch sử xử lý (ADMISSION-041, ADMISSION-045)

Nhánh `feat/m02-admissions-overview-history`. Thiết kế mục 12.1: Tuyển sinh có 7 tab — Tổng quan; Tất cả đơn; Chờ duyệt; Danh sách chờ; Lời mời; Lịch sử xử lý; Cài đặt form. Hiện `/giaovien/tuyen-sinh` chỉ có danh sách đơn lọc theo trạng thái; Danh sách chờ/Lời mời ở `/giaovien/loi-moi`; Cài đặt form ở tab Tuyển sinh của chi tiết lớp.

- Trên `/giaovien/tuyen-sinh` dùng `SectionTabs` theo `?tab=`: **Tổng quan** (mặc định), **Tất cả đơn** (danh sách hiện có), **Chờ duyệt** (danh sách hiện có lọc sẵn `PENDING`), **Danh sách chờ** và **Lời mời** (liên kết sang `/giaovien/loi-moi?tab=waitlist|invitations`, không nhân đôi màn), **Lịch sử xử lý**, **Cài đặt form** (chọn lớp → đi tới `/giaovien/lop-hoc/[classId]?tab=tuyen-sinh`). Giữ nguyên URL cũ đang dùng (`?status=`, `?id=`).
- **Tổng quan (ADMISSION-041):** lọc theo lớp (tùy chọn) và khoảng ngày; số đơn theo trạng thái, tính theo **đơn duy nhất** (mỗi `Application` một lần, không đếm theo revision/sự kiện); đơn chưa xác minh không tính là đơn chờ duyệt. Thêm số lời mời đang chờ, số giữ chỗ còn hạn, số người chờ `WAITING`, tỉ lệ đơn → vào lớp. Trạng thái rỗng khi chưa có đơn.
- **Lịch sử xử lý:** dòng thời gian các thao tác xử lý đơn/lời mời/danh sách chờ trong workspace (duyệt, từ chối, chuyển chờ, khôi phục, thu hồi, phát hành lại, đổi thứ tự, nhận/từ chối lời mời, hết hạn), lọc theo lớp, loại thao tác, khoảng ngày; cursor `(createdAt, id)`, `limit` theo `M02_LIMITS`.
  - Nguồn đề xuất: `AuditEvent` với `action` thuộc `M02_EVENTS` tương ứng. **Lưu ý bảo mật:** `AuditEvent` không có RLS (chỉ `GRANT SELECT, INSERT`), nên service bắt buộc lọc `workspaceId` bằng workspace của actor lấy từ `teacherTransaction`, không nhận `workspaceId` từ client, và có integration test giáo viên B không thấy lịch sử của A.
  - DTO chỉ gồm trường đã whitelist: thời điểm, người thao tác (tên hiển thị), loại thao tác, mã đơn/lời mời, tên lớp, lý do do giáo viên nhập. **Không** trả `before`/`after` thô, `ipHash`, `userAgent`, ghi chú riêng, token hay email người nộp đầy đủ.
  - Nếu thấy `AuditEvent` không đủ dữ liệu hoặc cần index/policy mới: dừng, ghi “Yêu cầu”.
- File được sửa: `backend/services/src/m02/admissions/**` (service mới, ví dụ `overview.ts`, `history.ts`), `backend/domain/src/m02-admissions.ts`, `frontend/src/app/api/m02/admissions/**` (route mới), `frontend/src/app/(portals)/giaovien/tuyen-sinh/**`, `frontend/src/features/m02/admissions/teacher/**`, `frontend/i18n/src/m02-admissions.ts` (khóa `m02Admissions*`, đủ vi/en/zh-CN), `tests/{unit,integration,e2e}/m02-admissions-*`.
- Test: unit cho cách đếm đơn duy nhất; integration cho số liệu Tổng quan, cô lập workspace của Lịch sử, DTO không lộ trường cấm; E2E giáo viên mở từng tab trên desktop + mobile 390 px, có kiểm tra axe.

### 9.2 Thông báo cho học viên của lớp khi lớp kết thúc (thiết kế mục 8.8)

Nhánh `feat/m02-class-completed-student-notice`. Hiện `m02.class.completed` chỉ báo người bị thu hồi lời mời/hủy đơn (`m02ClassCompletedEmails`, `m02ClassCompletedNotifications`, `completionAudience` trong `backend/services/src/m02/admissions/jobs.ts`). Bổ sung báo cho **học viên đang học** của lớp (membership chuyển `COMPLETED` đúng lần kết thúc này):

- Thông báo web `kind: "class_completed"` trỏ tới `/hocvien/lop-hoc` (học viên vẫn đọc được lớp qua membership); email ba locale theo locale hồ sơ nếu đọc được, không thì cả vi/en/zh-CN như phần đang có. Nội dung trung tính: lớp đã kết thúc, không kèm link họp/ghi chú riêng.
- Khớp đúng lần kết thúc hiện tại bằng mốc thời gian như phần thu hồi/hủy (`completedAt` = `lock.now`); mở lại rồi kết thúc lần nữa thì báo lần mới, chạy lại outbox thì không báo trùng (dedupe `(outboxEventId, userId, kind)` và `EmailDelivery`).
- Người vừa là học viên vừa có lời mời/đơn bị hủy chỉ nhận **một** thư.
- File được sửa: `backend/services/src/m02/admissions/jobs.ts`, `dispatch.ts`, `frontend/i18n/src/m02-admissions.ts` (`m02AdmissionsNotify_class_completed`), `tests/integration/m02-admissions-acceptance.test.ts` hoặc file test mới `m02-admissions-completed-*.test.ts`.
- Test integration: học viên ACTIVE nhận một thông báo + một thư đúng locale; học viên đã rời lớp trước đó không nhận; dedupe khi chạy lại; mở lại + kết thúc lần hai báo lần mới.

### 9.3 Rà a11y và mobile màn khóa học/lớp học

Nhánh `chore/m02-classrooms-a11y`. Sau đợt thiết kế lại (PR #11, #12) chưa có lượt rà này (nhật ký classrooms, giai đoạn 2).

- Phạm vi: `/giaovien/khoa-hoc` (danh sách, chi tiết, dialog), `/giaovien/lop-hoc` (thẻ + bảng, popup tạo lớp 4 bước, chi tiết lớp và các tab đang mở, dialog kết thúc/mở lại/xóa), trên desktop và mobile 390 px, ba chế độ Sáng/Tối/Theo thiết bị, ba ngôn ngữ.
- Tiêu chí: axe không có vi phạm `serious`/`critical`; dùng được hoàn toàn bằng bàn phím (thứ tự focus, focus trap trong dialog, Esc đóng); nhãn cho ô nhập/nút chỉ có icon; tương phản đạt WCAG AA ở cả Sáng/Tối; không cuộn ngang ở 390 px; vùng chạm ≥ 44 px cho thao tác chính.
- File được sửa: `frontend/src/features/m02/classrooms/**`, `frontend/src/app/(portals)/giaovien/{khoa-hoc,lop-hoc}/**`, `frontend/i18n/src/m02-classrooms.ts`, `tests/e2e/m02-classrooms*.spec.ts`. Lỗi nằm ở component dùng chung (`features/portals/shared/*`, `@qllh/ui`): ghi “Yêu cầu”, không sửa.
- Ghi bảng kết quả (màn, vấn đề, cách sửa) vào nhật ký.

### 9.4 Lưu ý môi trường local

- Worker pg-boss chạy trong Docker (`qllh-worker-1`) bằng mã của thư mục gốc; không chạy thêm worker thứ hai. Dev web của Codex dùng cổng 3100.
- `backend/.env` của chủ dự án hiện trỏ `S3_BUCKET=qllh-dev` (chuẩn bị R2) trong khi RustFS local chỉ có `qllh-private`/`qllh-ci`: chạy integration/E2E có tải ảnh với `S3_BUCKET=qllh-private` trong lệnh, **không sửa `.env`**.
- SMTP local đang trỏ Gmail nên smoke Mailpit (`foundation.test.ts`) và các bước đọc email qua Mailpit có thể lỗi vì môi trường; ghi rõ trong PR, CI là nơi kiểm chứng.
- Trước khi mở PR: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm build`, `pnpm test:integration`, và E2E của phần mình; ghi rõ test chưa chạy. Cập nhật mục tương ứng trong [trạng thái triển khai M02](m02-trang-thai-trien-khai.md) khi việc xong.
