# Realtime — Thiết kế chi tiết (thông báo tức thì, âm báo Pinky, tự làm mới, thông báo màn hình máy)

Trạng thái: **Accepted**, 11/12/2026. Kiến trúc ghi tại [ADR 0012](../adr/0012-realtime-sse-notifications.md). Đây là yêu cầu ngoài SRS V1, mở rộng chuông thông báo M02 (Q07) và các thông báo web của M03/M04/Meet; không thay đổi việc _ai_ nhận thông báo nào (bảng N22 và các thiết kế M02–M04 giữ nguyên).

## 1. Mục tiêu

1. Thông báo web mới tới chuông người nhận trong khoảng 1–2 giây, kèm toast và tiếng Pinky ngắn khi người dùng đang ở trang.
2. Màn hình đang mở (báo vắng, đơn tuyển sinh, lịch học, điểm danh, tài liệu, nhật ký…) tự tải lại khi có thông báo liên quan.
3. Khi trang mở nhưng người dùng ở tab/ứng dụng khác: thông báo của hệ điều hành (nếu người dùng bật).
4. Người dùng tự bật/tắt từng loại âm thanh trên thiết bị của mình.

Ngoài phạm vi: Web Push (khi đã đóng trang), banner hệ thống/bảo trì realtime, cưỡng chế đăng xuất tức thì, cổng Admin (không có chuông), cộng tác soạn thảo thời gian thực (`SEC-024`), tùy chọn kênh/digest (M08).

## 2. Quyết định của chủ dự án (11/12/2026)

| #   | Câu hỏi                  | Quyết định                                                                                                  |
| --- | ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Q01 | Tính năng realtime       | Thông báo tức thì + âm thanh; tự làm mới danh sách; thông báo trên màn hình máy. Không làm banner hệ thống. |
| Q02 | Kiểu âm thanh            | Giọng Pinky (clip MP3 sẵn có, đã chuẩn hóa độ to).                                                          |
| Q03 | Nơi lưu cài đặt âm thanh | Theo thiết bị (localStorage). Xác nhận lại "làm như quyết định cũ" khi được hỏi về lưu theo tài khoản.      |
| Q04 | Giao thức                | SSE + PostgreSQL LISTEN/NOTIFY (không Redis, không WebSocket, không thêm dependency).                       |
| Q05 | Thông báo màn hình máy   | Notification API khi trang đang mở; mặc định tắt, xin quyền khi người dùng bấm bật.                         |
| Q06 | Màn hình đang soạn       | Không tự làm mới màn hình điểm danh một buổi và soạn nhật ký (tránh ghi đè thay đổi chưa lưu).              |

## 3. Luồng

```
Giao dịch nghiệp vụ ──INSERT OutboxEvent──► trigger → NOTIFY qllh_outbox ──► worker chạy outbox-dispatch ngay
worker outbox-dispatch ──INSERT Notification──► trigger → NOTIFY qllh_realtime {u,id,k,c}
web RealtimeHub (1 kết nối LISTEN) ──lọc userId──► SSE GET /api/realtime
tab leader (Web Locks) ──BroadcastChannel──► các tab khác
  → chuông tải /api/m02/notifications, toast + giọng Pinky (tab đang dùng, đang hiện)
  → thông báo màn hình máy (tab đang dùng nhưng ẩn) → useLiveRefresh(chủ đề) ở màn hình đang mở
```

| Thành phần         | Vị trí                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Trigger            | `backend/database/prisma/migrations/202612190001_realtime_notify`                                                   |
| Kết nối LISTEN bền | `backend/database/src/listen.ts` (`@qllh/database/listen`)                                                          |
| Đánh thức outbox   | `backend/src/index.ts` (`wakeOutbox`)                                                                               |
| Hub + SSE          | `backend/src/realtime/` (`@qllh/backend/realtime`), `frontend/src/app/api/realtime/route.ts`                        |
| Client             | `frontend/src/features/realtime/` (catalog, bus, connection, notification-center, sound, desktop, use-live-refresh) |
| Cài đặt âm thanh   | `frontend/src/features/sound/` (prefs, sound-settings)                                                              |

## 4. Giao thức SSE

- `GET /api/realtime`, cookie phiên như mọi API. Lỗi: `401` chưa đăng nhập, `403` Admin, `503 REALTIME_BUSY` khi vượt 10 luồng/người hoặc 1.000 luồng/tiến trình.
- Header: `text/event-stream`, `cache-control: no-cache, no-store, no-transform`, `x-accel-buffering: no`.
- Sự kiện: `retry: 5000`; `ready` (mở xong); `notification` `{id, kind, category}`; `resync` (hub vừa nối lại LISTEN); `reauth` (phiên hết hạn, luồng đóng); comment `: ping` 25 giây/lần.
- Client: `EventSource` tự nối lại theo `retry`. Nếu server trả lỗi (EventSource đóng hẳn) thì thử lại 5 giây → tối đa 5 phút. Mỗi lần `ready` sau lần đầu phát `resync`. Mất kết nối thì chuông poll dự phòng 5 phút/lần.

## 5. Danh mục loại thông báo

Nguồn duy nhất: `frontend/src/features/realtime/catalog.ts` — khóa chữ (giữ nguyên các khóa `m02AdmissionsNotify_*`, `m03ScheduleNotify_*`, `m03AttendanceNotify_*`, `m04Notify_*`, `integrationNotify_*`), mức âm và chủ đề.

| Mức       | Tiếng Pinky (clip không lời) | Loại tiêu biểu                                                                                                                                                                                                                                   |
| --------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| important | aha, wow                     | `application_new`, `waitlist_seat_available`, `absence_submitted`, `absence_needs_reconfirm`, `dispute_opened`, `request_submitted_*`, `lesson_starting_soon`, `lesson_rescheduled`, `lesson_cancelled`, `lesson_link_missing`, `attendance_due` |
| positive  | yay, woohoo, yeah            | `invitation_accepted`, `absence_approved`, `request_approved_*`, `dispute_resolved_changed`                                                                                                                                                      |
| negative  | aww, oops, hmm               | `invitation_declined/expired`, `absence_rejected`, `request_rejected_*`, `attendance_warning`, `object_rejected/failed`, `quota_90/100`, `journal_schedule_failed`, `google_reconnect_required`                                                  |
| info      | oh, mhm                      | còn lại (lịch được công bố, tài liệu chia sẻ, nhật ký đăng, kết quả điểm danh…)                                                                                                                                                                  |
| silent    | —                            | `application_stale`, `waitlist_stale`, `lesson_reminder` (24 giờ): chỉ hiện trong chuông                                                                                                                                                         |

Chủ đề: `notifications` (mọi loại), `admissions`, `absences`, `attendance`, `schedule`, `membership`, `documents`, `feedback`, `classes`, `integration`, `program`. Loại lạ (backend mới hơn frontend): chữ chung, mức `info`, chỉ làm mới chuông.

**Tín hiệu đồng bộ (category `SYNC`, 12/12/2026).** Có dữ liệu cần màn hình đang mở tự cập nhật nhưng KHÔNG đáng thành thông báo (ví dụ giáo viên tự lưu giáo án mỗi vài giây). Service gọi `signalSync(tx, kind, targetId, userIds)` (`backend/services/src/m04/shared/live-sync.ts`) — `pg_notify` thẳng lên kênh `qllh_realtime`, không tạo dòng `Notification`, chỉ giao khi transaction commit. Payload cùng dạng `{u, id, k, c: "SYNC"}`, chỉ có định danh. Frontend (`SYNC_KINDS` trong `catalog.ts`): không vào chuông, không toast/âm báo, chỉ làm mới chủ đề tương ứng. Loại hiện có: `program_draft_changed` → chủ đề `program` (lưu giáo án, dùng mẫu, sao chép, lưu tổng quan lớp, đổi cài đặt công bố): **chỉ giáo viên**, vì học viên không đọc bản soạn (ADR 0015). `program_changed` → chủ đề `program` (công bố, ẩn, hiện lại, hẹn, hủy hẹn): giáo viên luôn nhận; học viên ACTIVE/PAUSED/COMPLETED chỉ nhận khi điều họ thấy thay đổi — hẹn cập nhật cho nội dung đang mở thì không. Công bố hàng loạt gộp một tín hiệu mỗi lớp. `schedule_changed` → chủ đề `schedule` (mọi thay đổi buổi học, phát tập trung ở `emitScheduleEvent` của M03 và khi kết thúc lớp, cùng người nhận): thông báo lịch học do worker gửi sau, chỉ tới học viên và không có với các thay đổi nhỏ như đổi tên buổi, nên không đủ để màn đang mở luôn đúng. Tab Chương trình của học viên nghe `documents`, `program`, `schedule`, `membership`; tab Chương trình và trang soạn giáo án của giáo viên nghe `program`, `schedule`.

## 6. Trình bày

- Chỉ **tab đang dùng** (ghi ở `localStorage` `qllh.realtime.activeTab` khi tab hiện/được focus; không có thì leader) trình bày.
- Tab đang hiện: tối đa 3 toast riêng (nút "Mở" → `POST /api/m02/notifications/read` → đường dẫn đã kiểm quyền), nhiều hơn thì một toast tóm tắt có nút "Xem" mở chuông. Toast realtime không kèm tiếng "ting" (đã có giọng Pinky).
- Tab ẩn: thông báo màn hình máy (tiêu đề tên thương hiệu, nội dung là câu thông báo đã dịch, `tag` = id thông báo để không trùng).
- Âm báo: một clip theo mức cao nhất của chùm, giãn tối thiểu 4 giây; im lặng nếu chưa tương tác với trang (chính sách autoplay) hoặc tab ẩn.
- Chuông: số chưa đọc cập nhật ngay; vùng `aria-live="polite"` đọc "Bạn có N thông báo mới"; chuông lắc nhẹ chỉ khi `prefers-reduced-motion` không bật.

## 7. Cài đặt âm thanh (theo thiết bị)

| Khóa localStorage          | Mặc định | Ý nghĩa                             |
| -------------------------- | -------- | ----------------------------------- |
| `qllh.sound.notifications` | bật      | Pinky báo khi có thông báo mới      |
| `qllh.mascot.sound`        | bật      | Giọng Pinky khi tương tác (khóa cũ) |
| `qllh.sound.toasts`        | bật      | Tiếng "ting" của toast              |
| `qllh.notify.desktop`      | tắt      | Thông báo màn hình máy (cần quyền)  |

Giao diện: menu "Âm thanh và thông báo" ở thanh đầu cổng (thay nút loa Pinky; Admin không có mục thông báo) và tab **Âm thanh** trong trang Tài khoản (`?tab=sound`) có nút nghe thử từng mức và hướng dẫn khi trình duyệt chặn quyền. Trang đăng nhập giữ nút loa Pinky.

## 8. Màn hình tự làm mới

| Màn hình                                                  | Chủ đề                                              |
| --------------------------------------------------------- | --------------------------------------------------- |
| GV: Tuyển sinh, tab tuyển sinh của lớp                    | admissions                                          |
| GV: Điểm danh (buổi, báo vắng, đối soát)                  | attendance, absences, schedule                      |
| GV: Học viên (yêu cầu tạm nghỉ/quay lại/thôi học)         | membership                                          |
| GV: Lịch dạy                                              | schedule                                            |
| GV: Kho tài liệu; nhật ký lớp                             | documents; journal                                  |
| GV/HV: trang chủ                                          | các chủ đề tương ứng của cổng                       |
| HV: Lịch học, lớp của tôi, tab buổi học/kết quả/báo vắng  | schedule, classes, membership, attendance, absences |
| HV: Tài liệu, nhật ký lớp                                 | documents, journal                                  |
| GV: tab Chương trình (danh sách buổi, tổng quan, giáo án) | program                                             |
| HV: tab Chương trình (chờ 1,5 giây để gộp nhiều thay đổi) | documents, program, schedule, membership            |
| Kết nối Google (trạng thái)                               | integration                                         |

Không gắn: điểm danh một buổi (`lesson-attendance-screen`), soạn nhật ký (`journal-editor-screen`).

Ô soạn giáo án/tổng quan lớp vẫn nghe `program` (Q06 giữ nguyên ý): bản server mới chỉ được áp khi ô KHÔNG còn gì chưa lưu (`useVersionedAutosave`, tham số `remote`); đang soạn dở thì bỏ qua, lần lưu sau gặp xung đột và giáo viên chọn bản.

## 9. Bảo mật và vận hành

- Tín hiệu chỉ có định danh; nội dung luôn qua API đã kiểm quyền (NOTIFY-005, NOTIFY-011). Hub chỉ chuyển tín hiệu cho đúng `userId` của phiên.
- Kiểm lại phiên 5 phút/lần; phiên bị thu hồi → `reauth` → trang tải lại và khung cổng chuyển về đăng nhập.
- Caddy không nén `/api/realtime`; Cloudflare proxy giữ được SSE nhờ heartbeat 25 giây.
- Worker: mất LISTEN thì log cảnh báo, nối lại với backoff (1 → 30 giây) và quét outbox ngay khi nối lại; chu kỳ 5 giây vẫn chạy.

## 10. Kiểm thử

- Unit (`tests/unit/realtime/`): hub chia tín hiệu đúng người, bỏ payload hỏng, `resync` khi nối lại, giới hạn kết nối; khung SSE (retry/ready/notification/ping/reauth, dọn khi abort); danh mục đủ bản dịch vi/en/zh-CN và chủ đề hợp lệ; âm báo giãn 4 giây, clip không lời; cài đặt mặc định, khóa cũ, storage bị chặn; `useLiveRefresh` gộp tín hiệu, chờ tab hiện, hủy khi unmount.
- Integration (`tests/integration/realtime.test.ts`, DB thật): insert `Notification` → hub nhận đúng người; rollback không phát; insert `OutboxEvent` → kênh `qllh_outbox`.
- Thủ công/E2E: hai trình duyệt (giáo viên, học viên) — học viên gửi báo vắng, chuông giáo viên tăng và danh sách báo vắng tự cập nhật không cần tải lại trang.
