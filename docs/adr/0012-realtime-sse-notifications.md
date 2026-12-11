# ADR 0012 — Realtime: thông báo tức thì qua SSE + PostgreSQL LISTEN/NOTIFY, âm báo giọng Pinky

Trạng thái: **Accepted**, 11/12/2026. Chủ dự án yêu cầu "tích hợp realtime cho hệ thống, có âm thanh" và chọn phạm vi, kiểu âm thanh, nơi lưu cài đặt trong phiên ngày 11/12/2026. Chi tiết: [thiết kế realtime](../02-tong-quan/realtime-thiet-ke-chi-tiet.md).

## Bối cảnh

- Nghiệp vụ M01–M04 và tích hợp Meet đã ghi `OutboxEvent` trong cùng transaction; worker `outbox-dispatch` (pg-boss, chạy 5 giây/lần) tạo `Notification` (RLS: chỉ chủ sở hữu đọc) và email.
- Chuông thông báo (M02 Q07) tải lại 60 giây/lần; các danh sách (báo vắng, đơn tuyển sinh, lịch học…) chỉ cập nhật khi người dùng tự thao tác. Giáo viên chờ đơn báo vắng hay học viên chờ kết quả có thể trễ tới hơn một phút.
- Hạ tầng: một VPS, **một** tiến trình web, một worker, Caddy, Cloudflare proxy (mây cam). Không Redis.
- Trung tâm thông báo đầy đủ, tùy chọn kênh và digest vẫn thuộc M08; Web Push/SMS/Zalo ngoài phạm vi (`NOTIFY-001`).

## Quyết định

1. **Chuyển tín hiệu bằng PostgreSQL LISTEN/NOTIFY**, không thêm dịch vụ:
   - Trigger `AFTER INSERT ON "Notification"` phát `pg_notify('qllh_realtime', {u, id, k, c})` — chỉ định danh người nhận, id, loại, nhóm. NOTIFY chỉ giao khi commit nên rollback không phát gì.
   - Trigger `AFTER INSERT ON "OutboxEvent" FOR EACH STATEMENT` phát `qllh_outbox`; worker LISTEN và chạy `outbox-dispatch` ngay (đánh thức worker pg-boss), chu kỳ 5 giây giữ làm dự phòng.
2. **Server-Sent Events** tại `GET /api/realtime` (route handler Next, runtime Node): cùng quyền với chuông (giáo viên/học viên; Admin không có). Một kết nối LISTEN dùng chung cho cả tiến trình web (`RealtimeHub`), chia theo `userId`. Heartbeat 25 giây (dưới timeout 100 giây của Cloudflare), `retry` 5 giây, kiểm lại phiên 5 phút/lần (hết phiên → `reauth`), giới hạn 10 luồng/người và 1.000 luồng/tiến trình. Không dùng WebSocket: chỉ cần một chiều server → trình duyệt, SSE đi qua Caddy/Cloudflare không cần cấu hình riêng ngoài việc bỏ nén.
3. **Tín hiệu không mang dữ liệu nghiệp vụ.** Trình duyệt luôn tải nội dung qua API sẵn có (đã kiểm quyền + RLS, mở thông báo vẫn kiểm lại quyền — `NOTIFY-005`); không link họp, token hay ghi chú nội bộ trong tín hiệu (`NOTIFY-011`). Bảng `Notification` vẫn là nguồn sự thật: mất tín hiệu không mất dữ liệu; nối lại thì `resync` (tải lại chuông và màn hình).
4. **Một kết nối mỗi trình duyệt:** tab "leader" (Web Locks) giữ `EventSource`, phát lại cho các tab khác qua `BroadcastChannel`. Chỉ **tab đang dùng** (hiện/được focus gần nhất) hiện toast, phát âm hoặc thông báo màn hình máy — không lặp giữa các tab.
5. **Âm báo bằng giọng Pinky** (chủ dự án chọn): dùng lại bộ phát và các clip MP3 Pinky đã chuẩn hóa độ to (−18 LUFS), chỉ clip **không lời** để mọi ngôn ngữ nghe như nhau; bốn mức `info`/`important`/`positive`/`negative`, loại `silent` chỉ hiện trong chuông. Một chùm thông báo phát một clip theo mức cao nhất, giãn tối thiểu 4 giây. Giữ quy tắc player: không phát trước tương tác đầu tiên, tab ẩn không phát.
6. **Thông báo trên màn hình máy** (Notification API) khi trang mở nhưng tab ẩn — **không phải Web Push**, không service worker. Mặc định tắt, chỉ xin quyền khi người dùng bấm bật.
7. **Cài đặt âm thanh lưu theo thiết bị** (localStorage, chủ dự án chọn và xác nhận lại ngày 11/12/2026): giọng Pinky khi tương tác (khóa cũ `qllh.mascot.sound`), Pinky báo thông báo mới, tiếng toast (trước đây không tắt được), thông báo màn hình máy. Không đổi database; không phải tùy chọn kênh thông báo của M08.
8. **Màn hình tự làm mới** theo "chủ đề" suy ra từ loại thông báo (`useLiveRefresh`, `LiveRouterRefresh`); gộp tín hiệu 800 ms, tab ẩn thì chờ tới khi hiện lại; không gắn vào màn hình đang soạn/nháp.

## Hệ quả

- Độ trễ từ lúc commit nghiệp vụ tới chuông của người nhận còn khoảng 1 giây (outbox được đánh thức ngay) thay vì 5–65 giây.
- Thêm 1 kết nối PostgreSQL cho web và 1 cho worker (LISTEN). Mỗi trình duyệt đang mở cổng giữ một kết nối HTTP dài tới web.
- Caddy không nén `/api/realtime` (`infra/Caddyfile`). Nếu sau này có nhiều tiến trình web, LISTEN/NOTIFY vẫn chạy được (mỗi tiến trình một hub) — không cần đổi kiến trúc.
- Chỉ sự kiện tạo `Notification` mới được đẩy realtime; muốn đẩy sự kiện khác (ví dụ banner hệ thống, cưỡng chế đăng xuất) phải bổ sung thiết kế.
- Loại thông báo mới phải thêm vào `frontend/src/features/realtime/catalog.ts` (chữ, mức âm, chủ đề); test kiểm đủ bản dịch vi/en/zh-CN.
