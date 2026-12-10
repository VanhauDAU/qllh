# Tích hợp Google Meet — Thiết kế chi tiết giai đoạn 1 (kết nối Google, tạo link Meet cho lớp/buổi)

Trạng thái: **Accepted**, 10/12/2026. Chủ dự án đã duyệt thiết kế và chấp nhận toàn bộ phương án Q01–Q06 ở mục 15. Kiến trúc ghi tại [ADR 0008](../adr/0008-google-meet-integration.md). Theo Q01, chỉ bắt đầu code **sau khi M04 hoàn thành** và trước M05. Ngày 10/12/2026 giai đoạn 1 đã được code theo quyết định "Làm ngay" của chủ dự án (trước khi M04 được nghiệm thu); tiến độ, các điểm khác thiết kế và việc còn lại xem [trạng thái triển khai](google-meet-trang-thai-trien-khai.md).

Đây là **yêu cầu mới ngoài SRS V1**. Nó mở rộng phần link học trực tuyến của M02/M03, nên phải giữ đúng [thiết kế M03](m03-thiet-ke-chi-tiet.md) (Q01–Q13), nhất là M03-D08/D10: học viên không bao giờ thấy link thô, chỉ vào qua `GET /api/m03/lessons/{id}/join`.

Nguồn:

- [Thiết kế M01](m01-thiet-ke-chi-tiet.md): mỗi giáo viên có đúng một workspace; Google đăng nhập qua Better Auth.
- [Thiết kế M02](m02-thiet-ke-chi-tiet.md): link mặc định của lớp, mã hóa bằng `encryptField` (AES-256-GCM, `keyVersion`).
- [Thiết kế M03](m03-thiet-ke-chi-tiet.md): buổi kế thừa link từ lớp, `modeOverridden`, revision chỉ ghi cờ "link đã đổi", sweeper nhắc thiếu link trước 60 phút.
- Trao đổi với chủ dự án ngày 10/12/2026: tự động hóa "tạo link Meet → họp → ghi hình → YouTube → hiển thị trên web", chia làm 2 giai đoạn; tài khoản Google dùng cho Meet có thể khác tài khoản đăng nhập.

## 1. Mục tiêu

Giáo viên bấm một nút để có link Google Meet cho lớp hoặc cho một buổi, không phải mở Meet, tạo phòng rồi dán link thủ công.

Khi hoàn thành giai đoạn 1, hệ thống phải chứng minh được:

1. Giáo viên kết nối **một** tài khoản Google bất kỳ cho workspace của mình. Tài khoản này có thể khác tài khoản đăng nhập QLLH.
2. Bấm "Tạo link Google Meet" ở lớp hoặc ở buổi sẽ tạo phòng Meet thật thuộc tài khoản đã kết nối. Link được lưu mã hóa đúng như link nhập tay của M02/M03.
3. Học viên vào lớp đúng như M03 hiện nay (cửa sổ join, `303`, không lộ link). Không có đường mới tới link.
4. Ngắt kết nối thì thu hồi token ở Google và xóa token ở QLLH. Các link đã tạo vẫn dùng được.
5. Token Google không bao giờ xuất hiện ở log, audit, outbox, DTO, revision hay trình duyệt.
6. Lỗi từ Google (hết quyền, tài khoản bị chặn API, quá hạn mức, Google lỗi) có thông báo rõ và cách xử lý, không làm hỏng dữ liệu buổi học.

## 2. Phạm vi

### 2.1 Trong giai đoạn 1

- Kết nối/kết nối lại/đổi tài khoản/ngắt kết nối Google cho workspace (trang Cài đặt workspace → mục **Tích hợp**).
- Tạo link Meet cho **lớp** (link mặc định, dùng lại luồng "áp dụng cho các buổi tương lai chưa ghi đè" của M03).
- Tạo link Meet riêng cho **một buổi** (đặt `modeOverridden = true` như sửa link tay).
- Thay link Meet đang có bằng link mới (xác nhận, báo học viên "link đã cập nhật" như M03).
- Nhập link tay vẫn hoạt động như cũ, kể cả khi không kết nối Google.

### 2.2 Ngoài giai đoạn 1 (ghi trước để không chặn giai đoạn 2)

| Chức năng                                         | Giai đoạn 1 chuẩn bị gì                                           | Giai đoạn                                      |
| ------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------- |
| Tự động ghi hình (bật ghi hình sẵn khi tạo phòng) | Lưu `meetSpaceName` trên lớp/buổi để ánh xạ bản ghi về buổi       | 2                                              |
| Lấy bản ghi từ Drive, đăng YouTube, hiện trên web | Bảng kết nối có danh sách quyền đã cấp; có thể xin thêm quyền sau | 2                                              |
| Tạo sự kiện Google Calendar, mời học viên         | Không. Trái M03-D10 (link không đi qua email/lịch)                | Không làm                                      |
| Bot tự tham gia họp để quay                       | Không                                                             | Không làm (dễ hỏng, có thể vi phạm điều khoản) |
| Zoom, Microsoft Teams                             | Bảng kết nối có cột `provider` để mở rộng                         | Chưa lên kế hoạch                              |
| Tự tạo link cho mọi buổi trực tuyến còn thiếu     | Q04                                                               | Tùy quyết định Q04                             |

Giai đoạn 2 cần thiết kế và ADR riêng. Các ràng buộc đã biết ở mục 14.

## 3. Quyết định thiết kế

| Mã     | Quyết định                                                                                                                                                                                                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GM-D01 | **Kết nối theo workspace, tách khỏi đăng nhập.** Bảng mới `WorkspaceIntegration`, không dùng bảng `Account` của Better Auth. Tài khoản Google kết nối có thể khác email đăng nhập; không yêu cầu khớp email. Gỡ liên kết Google đăng nhập không ảnh hưởng kết nối Meet và ngược lại.                                |
| GM-D02 | **OAuth client riêng** (`GOOGLE_INTEGRATION_CLIENT_ID/SECRET`) trong cùng Google Cloud project, redirect URI riêng `/api/integrations/google/callback`. Đăng nhập giữ phạm vi quyền tối thiểu; màn hình đồng ý khi kết nối Meet chỉ xin quyền Meet.                                                                 |
| GM-D03 | **Phạm vi quyền tối thiểu:** `openid`, `email` (để hiện "Đang kết nối với …") và `https://www.googleapis.com/auth/meetings.space.created` (tạo và quản lý phòng do chính ứng dụng tạo). Không xin Calendar, Drive, YouTube ở giai đoạn 1.                                                                           |
| GM-D04 | **Dùng Google Meet REST API v2 `spaces.create`**, gọi bằng `fetch`. **Không thêm dependency** (`googleapis`, SDK OAuth).                                                                                                                                                                                            |
| GM-D05 | **Chỉ lưu refresh token, mã hóa** bằng `encryptField` (AES-256-GCM, `keyVersion`) như link họp. Access token chỉ giữ trong bộ nhớ tiến trình, tối đa đến khi hết hạn, không ghi DB. Không token nào ra log/audit/outbox/DTO.                                                                                        |
| GM-D06 | **Không giữ transaction DB trong lúc gọi Google.** Luồng: kiểm tra quyền và đọc `version` → gọi Google ngoài transaction → transaction ghi link, kiểm tra `version` không đổi. Nếu lệch version thì phòng vừa tạo bị bỏ (vô hại, chỉ ghi log `meet_space_orphaned`), người dùng được báo dữ liệu đã đổi và tải lại. |
| GM-D07 | **Link Meet là link bình thường.** Lưu vào đúng cột `meetingUrlCipher` của lớp/buổi. Join, lobby, nhắc lịch, `.ics`, revision và quyền học viên của M03 giữ nguyên. Thêm `meetingProvider` (`MANUAL`/`GOOGLE_MEET`) và `meetSpaceName` để hiển thị nhãn và phục vụ giai đoạn 2.                                     |
| GM-D08 | **Chủ phòng là tài khoản đã kết nối.** Đổi hoặc ngắt kết nối không đổi hay xóa link cũ. UI nhắc giáo viên vào họp bằng đúng tài khoản đó để có quyền chủ trì.                                                                                                                                                       |
| GM-D09 | **Module backend mới `integrations`** trong modular monolith (`backend/services/src/integrations/google`). Module `schedule`/`classrooms` gọi qua service function; không có API server riêng.                                                                                                                      |

## 4. Kiến trúc

```mermaid
flowchart LR
  UI[Giáo viên: Cài đặt / Lớp / Buổi] --> RH[Route Handler Next.js]
  RH --> INT[integrations/google]
  RH --> CLS[m02 classrooms]
  RH --> SCH[m03 schedule]
  CLS --> INT
  SCH --> INT
  INT --> CRY[crypto M02: encryptField]
  INT -->|fetch| GOAUTH[oauth2.googleapis.com]
  INT -->|fetch| GMEET[meet.googleapis.com v2]
  INT --> DB[(PostgreSQL: WorkspaceIntegration)]
  CLS --> DB
  SCH --> DB
```

Hàm của module `integrations/google`:

- `startConnect(actor, returnTo)` → URL tới Google, kèm `state` và PKCE.
- `completeConnect(actor, code, state)` → đổi code lấy token, kiểm tra quyền đã cấp, lưu kết nối.
- `disconnect(actor)` → thu hồi token ở Google (lỗi thu hồi vẫn xóa ở QLLH), xóa cipher.
- `getStatus(actor)` → DTO trạng thái, không có token.
- `createMeetSpace(workspaceId)` → `{ meetingUri, spaceName }` hoặc `DomainError`.
- `getAccessToken(workspaceId)` (nội bộ) → làm mới token, cache trong bộ nhớ theo `workspaceId` + `connectionVersion`.

## 5. Mô hình dữ liệu

### 5.1 Bảng mới `WorkspaceIntegration`

| Cột                          | Kiểu / ràng buộc                                         | Ghi chú                                                       |
| ---------------------------- | -------------------------------------------------------- | ------------------------------------------------------------- |
| `id`                         | text PK                                                  |                                                               |
| `workspaceId`                | FK                                                       | RLS theo workspace                                            |
| `provider`                   | enum `GOOGLE`                                            | Mở rộng sau                                                   |
| `status`                     | enum `ACTIVE` / `NEEDS_RECONNECT`                        | Ngắt kết nối thì **xóa hàng**, không giữ token                |
| `externalSubject`            | text                                                     | `sub` của Google, dùng nhận ra khi kết nối lại cùng tài khoản |
| `externalEmail`              | text, ≤320                                               | Chỉ để hiển thị                                               |
| `grantedScopes`              | text[]                                                   |                                                               |
| `refreshTokenCipher`         | bytea                                                    | `encryptField`                                                |
| `refreshTokenKeyVer`         | int                                                      |                                                               |
| `connectionVersion`          | int, tăng mỗi lần kết nối lại/đổi tài khoản              | Vô hiệu cache access token                                    |
| `connectedById`              | FK User                                                  | Chủ workspace                                                 |
| `connectedAt`, `lastUsedAt?` | timestamptz                                              |                                                               |
| `lastErrorCode?`             | text (`INVALID_GRANT`, `SCOPE_MISSING`, `API_DISABLED`…) | Không lưu thông điệp thô từ Google                            |

Unique `(workspaceId, provider)`. CHECK `status = 'ACTIVE'` ⇒ `refreshTokenCipher IS NOT NULL`.

### 5.2 Bảng mới `OAuthConnectState` (ngắn hạn)

`id` (= giá trị `state`, 32 byte ngẫu nhiên), `userId`, `workspaceId`, `codeVerifierCipher`, `returnTo` (đường dẫn nội bộ đã kiểm allowlist), `expiresAt` (10 phút), `consumedAt?`. Dùng một lần; job dọn xóa hàng quá hạn. Lưu DB thay vì cookie để kiểm tra được dùng một lần và gắn đúng phiên.

### 5.3 Cột thêm vào lớp và buổi

Trên `Classroom` (M02) và `Lesson` (M03):

- `meetingProvider` enum `MANUAL`/`GOOGLE_MEET`, mặc định `MANUAL`.
- `meetSpaceName?` text (dạng `spaces/…`). Không phải link, không đủ để vào họp, nhưng vẫn không trả cho học viên.

CHECK: `meetingProvider = 'GOOGLE_MEET'` ⇒ `meetingUrlCipher IS NOT NULL AND meetSpaceName IS NOT NULL`. Sửa link bằng tay thì đặt lại `MANUAL` và xóa `meetSpaceName`.

Kế thừa: buổi mới và luồng "áp dụng cho buổi tương lai chưa ghi đè" của M03 chép thêm `meetingProvider` và `meetSpaceName` cùng với `meetingUrlCipher`. `LessonRevision` chỉ ghi cờ `linkChanged` như cũ, thêm cờ `provider` (không chứa link).

### 5.4 RLS

| Bảng                   | Teacher (chủ)                   | Student / MEMBER | Admin                                             | System (worker)     |
| ---------------------- | ------------------------------- | ---------------- | ------------------------------------------------- | ------------------- |
| `WorkspaceIntegration` | Đọc/ghi hàng của workspace mình | Không            | Không đọc bảng; chỉ thống kê đếm qua hàm tổng hợp | Đọc (làm mới token) |
| `OAuthConnectState`    | Ghi/đọc hàng `userId` của mình  | Không            | Không                                             | Xóa hàng quá hạn    |

Hàm projection `member_lessons` / `member_lesson_join` của M03 **không** trả cột mới.

## 6. Luồng chính

### 6.1 Kết nối Google (SQ-GM-01)

```mermaid
sequenceDiagram
  actor GV as Giáo viên
  participant UI as Trang Tích hợp
  participant API as /api/integrations/google
  participant Svc as integrations/google
  participant G as Google OAuth
  GV->>UI: Bấm "Kết nối Google"
  UI->>API: POST /connect {returnTo}
  API->>Svc: startConnect — kiểm chủ workspace, workspace ACTIVE
  Svc->>Svc: tạo state + PKCE, lưu OAuthConnectState (10 phút)
  API-->>UI: {authorizeUrl}
  UI->>G: mở cửa sổ bật lên (dự phòng: chuyển trang)
  GV->>G: chọn tài khoản (có thể khác tài khoản đăng nhập), đồng ý
  G->>API: GET /callback?code&state
  API->>Svc: completeConnect — state đúng phiên, chưa dùng, chưa hết hạn
  Svc->>G: đổi code → refresh token + id_token
  Svc->>Svc: kiểm tra đã cấp đủ meetings.space.created
  Svc->>Svc: upsert WorkspaceIntegration (mã hóa token, connectionVersion+1), audit
  API-->>UI: đóng cửa sổ / quay về returnTo, hiện "Đã kết nối với …"
```

Tham số gửi Google: `access_type=offline`, `prompt=consent select_account` (luôn hiện màn chọn tài khoản để giáo viên chủ động chọn tài khoản khác), `code_challenge_method=S256`. Không dùng `login_hint` lấy từ email đăng nhập.

Nếu người dùng bỏ chọn quyền Meet trên màn hình đồng ý: không lưu, trả `GOOGLE_SCOPE_MISSING` kèm hướng dẫn kết nối lại và giữ ô quyền được chọn.

Kết nối khi đã có kết nối (đổi tài khoản): ghi đè hàng cũ, thu hồi refresh token cũ ở Google (sau khi lưu token mới thành công), `connectionVersion + 1`. Audit ghi email cũ → email mới.

### 6.2 Tạo link Meet cho buổi (SQ-GM-02)

```mermaid
sequenceDiagram
  actor GV as Giáo viên
  participant API as POST /api/m03/lessons/{id}/meet-link
  participant Sch as schedule
  participant Int as integrations/google
  participant G as Meet API
  participant DB as PostgreSQL
  GV->>API: {version, replace?, Idempotency-Key}
  API->>Sch: createMeetLink(actor, lessonId, version)
  Sch->>DB: đọc buổi (chủ, workspace ACTIVE, buổi DRAFT/SCHEDULED, chưa qua endsAt, mode ONLINE)
  alt buổi đã có link và replace ≠ true
    Sch-->>API: MEETING_LINK_EXISTS (UI hỏi xác nhận thay)
  end
  Sch->>Int: createMeetSpace(workspaceId)
  Int->>G: POST /v2/spaces (timeout 10 giây, thử lại 1 lần với 5xx/mạng)
  G-->>Int: {name, meetingUri}
  Int-->>Sch: {meetingUri, spaceName}
  Sch->>DB: transaction: khóa buổi, so version
  alt version đã đổi
    Sch-->>API: LESSON_VERSION_STALE (log meet_space_orphaned)
  else
    Sch->>DB: ghi cipher + GOOGLE_MEET + spaceName, modeOverridden=true, revision (cờ), audit, version+1
    Sch->>DB: nếu thay link trên buổi đã công bố: outbox "link đã cập nhật" (không chứa link)
    Sch-->>API: DTO giáo viên (có link giải mã, như Q13 M03)
  end
```

- Idempotency: dùng `IdempotencyRecord` của M01 với operation `lesson.meet_link.create`. Vì gọi Google nằm ngoài transaction, giữ key bằng **advisory lock theo `(workspaceId, lessonId)`** trong lúc gọi; request trùng chờ rồi đọc kết quả đã lưu. Bấm hai lần chỉ tạo một phòng.
- Kiểm tra `meetingUri` trả về: phải là `https://meet.google.com/…` và ≤ 2.048 ký tự (cùng validate với M03).

### 6.3 Tạo link Meet cho lớp

`POST /api/m02/classes/{id}/meet-link` theo cùng mẫu 6.2, ghi vào link mặc định của lớp. Sau khi thành công, UI mở dialog M03 sẵn có "Áp dụng cho N buổi tương lai chưa ghi đè?" (có preview số buổi). Không tự áp dụng.

Mặc định đề xuất: **một phòng cho cả lớp** (Q02). Nhờ vậy link cố định, giáo viên quen một phòng và gọi Google ít lần. Muốn tách bản ghi theo buổi ở giai đoạn 2 thì ánh xạ phiên họp về buổi theo thời gian (mục 14).

### 6.4 Ngắt kết nối

Dialog xác nhận nói rõ: "Các link Meet đã tạo vẫn dùng được. Bạn sẽ không tạo được link mới cho tới khi kết nối lại." Gọi `https://oauth2.googleapis.com/revoke`. Thu hồi thất bại vẫn xóa hàng ở QLLH, ghi `revokeFailed` vào audit để giáo viên tự gỡ ở trang tài khoản Google (UI đưa link). Link cũ trên lớp/buổi giữ `GOOGLE_MEET` để hiện nhãn.

### 6.5 Token hết hiệu lực

Khi làm mới token nhận `invalid_grant` (giáo viên đổi mật khẩu Google, gỡ quyền ứng dụng, token quá 6 tháng không dùng…): đặt `status = NEEDS_RECONNECT`, xóa cipher, báo web cho giáo viên một lần. Lệnh tạo link trả `GOOGLE_RECONNECT_REQUIRED`.

### 6.6 Khóa workspace, khóa tài khoản

Workspace `LOCKED` (M01, `AT-005`): chặn kết nối và tạo link; kết nối giữ nguyên, không tự thu hồi. Yêu cầu xóa tài khoản giáo viên: luồng xóa M01 gọi `disconnect` trước khi xóa dữ liệu.

## 7. Phân quyền

| Hành động                            | Chủ workspace (Teacher) | Học viên | Admin                                                    |
| ------------------------------------ | ----------------------- | -------- | -------------------------------------------------------- |
| Xem trạng thái kết nối, email Google | Có                      | Không    | Không (chỉ số workspace đã kết nối trong thống kê chung) |
| Kết nối / đổi / ngắt                 | Có                      | Không    | Không                                                    |
| Tạo link Meet cho lớp/buổi           | Có                      | Không    | Không                                                    |
| Vào họp                              | Như M03                 | Như M03  | Không                                                    |

Thứ tự kiểm tra giữ B3 của M03. Đối tượng ngoài phạm vi trả 404.

## 8. Hợp đồng HTTP và lỗi

| Method + đường dẫn                      | Mô tả                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `GET /api/integrations/google`          | Trạng thái: `{connected, status, email, connectedAt, scopes}`                                                       |
| `POST /api/integrations/google/connect` | `{returnTo}` → `{authorizeUrl}`                                                                                     |
| `GET /api/integrations/google/callback` | Callback Google; trả trang nhỏ đóng cửa sổ bật lên (`postMessage` chỉ tới origin của QLLH) hoặc `303` về `returnTo` |
| `DELETE /api/integrations/google`       | Ngắt kết nối                                                                                                        |
| `POST /api/m02/classes/{id}/meet-link`  | `{version, replace?}` + `Idempotency-Key`                                                                           |
| `POST /api/m03/lessons/{id}/meet-link`  | `{version, replace?}` + `Idempotency-Key`                                                                           |

Mã lỗi mới (envelope M01):

| Mã                          | Khi nào                                                                                     | UI                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `GOOGLE_NOT_CONNECTED`      | Chưa kết nối                                                                                | Nút "Kết nối Google" ngay trong ô link, quay lại đúng chỗ |
| `GOOGLE_RECONNECT_REQUIRED` | `NEEDS_RECONNECT`                                                                           | Nút "Kết nối lại"                                         |
| `GOOGLE_SCOPE_MISSING`      | Bỏ chọn quyền Meet khi đồng ý                                                               | Giải thích cần quyền nào, nút thử lại                     |
| `GOOGLE_STATE_INVALID`      | `state` sai, hết hạn, đã dùng, khác phiên                                                   | "Phiên kết nối đã hết hạn, hãy thử lại"                   |
| `GOOGLE_MEET_NOT_ALLOWED`   | Google từ chối tạo phòng (quản trị Workspace của tài khoản đó chặn Meet API/ứng dụng ngoài) | Gợi ý dùng tài khoản khác hoặc nhờ quản trị viên cho phép |
| `GOOGLE_RATE_LIMITED`       | Google trả 429 hoặc QLLH chặn (30 lần tạo/giờ/workspace)                                    | "Thử lại sau ít phút"                                     |
| `GOOGLE_UNAVAILABLE`        | 5xx/timeout sau khi đã thử lại                                                              | Thử lại; vẫn có thể dán link tay                          |
| `MEETING_LINK_EXISTS`       | Đã có link, chưa xác nhận thay                                                              | Dialog xác nhận thay link                                 |
| `LESSON_NOT_ONLINE`         | Buổi/lớp trực tiếp                                                                          | Nút ẩn; lỗi chỉ để chặn gọi API trực tiếp                 |

Dùng lại: `WORKSPACE_LOCKED`, `LESSON_STATE_INVALID`, `IDEMPOTENCY_CONFLICT`, lỗi version cũ (`PREVIEW_STALE`/mã stale hiện có của M02/M03 — chốt khi code theo mã đang dùng).

## 9. UI và luồng người dùng

Mọi màn: tiếng Việt / Trung giản thể (và tiếng Anh theo từ điển hiện có), Sáng / Tối / Theo thiết bị, mobile. Trang mới có `metadata` dịch qua `@/lib/page-metadata`.

### 9.1 Cài đặt workspace → Tích hợp → thẻ "Google Meet"

| Trạng thái      | Nội dung                                                                                                                                                                                      | Hành động                                                   |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Chưa kết nối    | Logo Google Meet, một câu lợi ích: "Tạo link Meet cho lớp chỉ với một lần bấm". Ghi chú nhỏ: "Có thể dùng tài khoản Google khác với tài khoản đăng nhập QLLH, ví dụ tài khoản của trường."    | Nút chính **Kết nối Google**                                |
| Đang kết nối    | Nút chuyển sang trạng thái chờ, có spinner; nếu trình duyệt chặn cửa sổ bật lên thì chuyển trang                                                                                              | —                                                           |
| Đã kết nối      | Huy hiệu xanh "Đã kết nối", avatar chữ cái + **email Google đang kết nối**, ngày kết nối. Nếu khác email đăng nhập: dòng nhắc "Khi dạy, hãy vào Meet bằng tài khoản này để có quyền chủ trì." | **Đổi tài khoản**, **Ngắt kết nối** (nút phụ, màu cảnh báo) |
| Cần kết nối lại | Huy hiệu vàng, lý do dễ hiểu ("Google đã thu hồi quyền truy cập")                                                                                                                             | Nút chính **Kết nối lại**                                   |

Không hiển thị danh sách scope kỹ thuật; chỉ một dòng "QLLH chỉ được tạo phòng họp, không đọc email, lịch hay tệp của bạn."

### 9.2 Ô "Link học trực tuyến" ở form lớp và form buổi

- Bên cạnh ô nhập link: nút phụ có icon Meet **Tạo link Google Meet**.
  - Chưa kết nối: bấm mở popover giải thích ngắn + nút "Kết nối Google". Kết nối xong quay lại form, dữ liệu đang nhập **không mất** (form giữ trạng thái; kết nối chạy trong cửa sổ bật lên).
  - Đã có link: hỏi "Thay link hiện tại bằng link Meet mới? Học viên sẽ nhận thông báo link đã đổi." (chỉ khi buổi đã công bố).
  - Đang tạo: nút bị khóa, spinner, chữ "Đang tạo phòng…"; không khóa cả form.
  - Thành công: ô link điền sẵn, toast "Đã tạo link Meet", nút sao chép và nút "Mở Meet" (tab mới).
- Link do Meet tạo có nhãn nhỏ "Google Meet · [email chủ phòng]" dưới ô. Sửa tay ô link thì nhãn biến mất (`MANUAL`).
- Lớp/buổi trực tiếp: không hiện nút.

### 9.3 Lịch dạy và chi tiết buổi

Buổi có `GOOGLE_MEET` hiện icon Meet nhỏ cạnh nút sao chép link (Q13 M03). Không đổi gì ở phía học viên: vẫn nút "Vào lớp" và lobby của M03.

### 9.4 Trạng thái trống và lỗi

Mỗi mã lỗi ở mục 8 có thông điệp dịch, nói rõ việc tiếp theo; không hiện thông điệp gốc từ Google. Lỗi tạo link không xóa link đang có.

## 10. Bảo mật và riêng tư

- Refresh token: AES-256-GCM, `keyVersion`, xoay khóa theo cơ chế M02. Access token chỉ trong bộ nhớ.
- `state` 32 byte ngẫu nhiên, dùng một lần, gắn `userId` + `workspaceId` + phiên, hết hạn 10 phút; PKCE S256; `returnTo` chỉ nhận đường dẫn nội bộ thuộc cổng giáo viên.
- Trang callback: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`; `postMessage` với `targetOrigin` cố định.
- Log: chỉ `workspaceId`, mã lỗi, mã HTTP của Google, thời gian gọi. Không log URL có `code`, token, link họp, `meetSpaceName`.
- Audit: `INTEGRATION_CONNECTED`, `INTEGRATION_ACCOUNT_CHANGED`, `INTEGRATION_DISCONNECTED`, `INTEGRATION_NEEDS_RECONNECT`, `MEET_LINK_CREATED` (lớp/buổi, không có link).
- Email Google kết nối là dữ liệu cá nhân của giáo viên: theo chính sách xuất/xóa dữ liệu của M01.
- Admin không đọc được email kết nối hay token.

## 11. Cấu hình và vận hành

- Env mới (chỉ `backend/.env`, mẫu ở `backend/.env.example`): `GOOGLE_INTEGRATION_CLIENT_ID`, `GOOGLE_INTEGRATION_CLIENT_SECRET`, `GOOGLE_INTEGRATION_REDIRECT_URI`. Thiếu biến thì tính năng ẩn (thẻ Tích hợp hiện "Chưa cấu hình trên máy chủ"); nhập link tay vẫn chạy.
- Cờ cấu hình hệ thống (registry `m01/admin.ts`): `integrations.google_meet_enabled` (mặc định tắt cho tới khi qua xác minh của Google), `integrations.meet_create_per_hour` (30).
- Google Cloud: bật Google Meet REST API; màn hình đồng ý OAuth loại External.
  - Ở chế độ **Testing**: tối đa 100 người dùng thử được khai báo và **refresh token hết hạn sau 7 ngày** — chỉ dùng cho local/staging.
  - Production cần **xác minh ứng dụng (verification)** cho scope Meet và xác minh tên miền, trang chính sách quyền riêng tư, điều khoản. Đây là việc ngoài code, cần làm trước khi bật cờ.
- Job: dọn `OAuthConnectState` quá hạn mỗi giờ.
- Metrics không PII: số kết nối theo trạng thái, số link tạo, lỗi theo mã, độ trễ gọi Google, số phòng mồ côi.

## 12. Kiểm thử

| Mã       | Ca                                                                                                                                                                                |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GM-T01` | Kết nối bằng tài khoản Google **khác** email đăng nhập → lưu đúng email kết nối; đăng nhập Google của giáo viên không đổi; gỡ liên kết Google đăng nhập không ảnh hưởng kết nối.  |
| `GM-T02` | `state` hết hạn / dùng lại / của người khác / `returnTo` ra ngoài → từ chối, không lưu.                                                                                           |
| `GM-T03` | Bỏ chọn quyền Meet → `GOOGLE_SCOPE_MISSING`, không có hàng kết nối.                                                                                                               |
| `GM-T04` | Tạo link cho buổi → cipher đúng, `GOOGLE_MEET`, `modeOverridden`; học viên join đúng cửa sổ M03 được `303` tới link Meet; DTO/`member_lessons` không có link hay `meetSpaceName`. |
| `GM-T05` | Bấm hai lần cùng `Idempotency-Key` → một lần gọi Google, một kết quả.                                                                                                             |
| `GM-T06` | Buổi bị sửa trong lúc gọi Google → `stale`, buổi không đổi, log phòng mồ côi.                                                                                                     |
| `GM-T07` | Thay link trên buổi đã công bố → thông báo "link đã cập nhật" không chứa link; revision chỉ có cờ.                                                                                |
| `GM-T08` | `invalid_grant` khi làm mới → `NEEDS_RECONNECT`, cipher bị xóa, giáo viên nhận một thông báo.                                                                                     |
| `GM-T09` | Ngắt kết nối khi Google lỗi thu hồi → vẫn xóa ở QLLH, audit `revokeFailed`; link cũ vẫn join được.                                                                                |
| `GM-T10` | Giáo viên B gọi tạo link cho buổi của A → 404; học viên gọi endpoint giáo viên → 404; workspace `LOCKED` → `WORKSPACE_LOCKED`.                                                    |
| `GM-T11` | Quét log/audit/outbox/revision: không có refresh token, access token, `code`, link họp.                                                                                           |
| `GM-T12` | RLS: ngữ cảnh `STUDENT`/`MEMBER`/Admin không đọc được `WorkspaceIntegration`.                                                                                                     |
| `GM-T13` | UI: 4 trạng thái thẻ kết nối, nút tạo link (chưa kết nối/đang tạo/thành công/lỗi), cửa sổ bật lên bị chặn → chuyển trang; vi/zh/en; sáng/tối; mobile; a11y.                       |

Google được giả lập bằng một server HTTP giả trong test integration (không gọi Google thật trong CI). Một spike thủ công với tài khoản thật ở chế độ Testing trước khi code (mục 13).

## 13. Backlog đề xuất

| Mã    | Việc                                                                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GM-00 | Spike: Google Cloud project, OAuth client riêng, gọi `spaces.create` với (a) Gmail cá nhân, (b) tài khoản Workspace; xác nhận scope đủ, link không hết hạn, phân loại scope để biết mức xác minh. |
| GM-01 | Migration `WorkspaceIntegration`, `OAuthConnectState`, cột `meetingProvider`/`meetSpaceName`, RLS, CHECK.                                                                                         |
| GM-02 | Module `integrations/google`: OAuth + PKCE, lưu/mã hóa token, làm mới, thu hồi, client Meet bằng `fetch`, ánh xạ lỗi.                                                                             |
| GM-03 | Endpoint tạo link lớp/buổi, idempotency + advisory lock, kế thừa sang buổi, thông báo đổi link.                                                                                                   |
| GM-04 | UI thẻ Tích hợp, nút tạo link trong form lớp/buổi, nhãn Meet, i18n, theme, mobile.                                                                                                                |
| GM-05 | Test GM-T01–T13, cập nhật tài liệu (HUONG-DAN-AI, README tổng quan).                                                                                                                              |

Hoàn thành: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` PASS; ghi rõ test chưa chạy.

## 14. Ràng buộc đã biết cho giai đoạn 2 (ghi chú, chưa quyết)

- **Ghi hình** chỉ có khi tài khoản kết nối thuộc gói Google Workspace có quyền ghi hình Meet. Gmail cá nhân không ghi hình được, kể cả bấm tay.
- Bật ghi hình tự động khi tạo phòng qua cấu hình phòng của Meet API (cần xác nhận lại khả dụng ở thời điểm thiết kế giai đoạn 2).
- Bản ghi nằm trong Drive của chủ phòng. Tải về cần quyền đọc Drive, thuộc nhóm **restricted** của Google: ứng dụng phục vụ người dùng bên ngoài phải qua **đánh giá bảo mật hằng năm**, tốn phí và thời gian.
- YouTube Data API: hạn mức mặc định 10.000 đơn vị/ngày **cho cả dự án** (mọi workspace dùng chung), mỗi lần đăng khoảng 1.600 đơn vị (≈ 6 video/ngày). Ứng dụng chưa qua kiểm duyệt API chỉ đăng được video riêng tư.
- Một phòng cho cả lớp (Q02): ánh xạ phiên họp (`conferenceRecords`) về buổi theo khoảng thời gian `startsAt`–`endsAt` của buổi.
- Theo [quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md), YouTube chỉ là link; video buổi học không đưa lên R2.
- Riêng tư: video học viên (có thể chưa thành niên) cần đồng ý ghi hình; video "Không công khai" ai có link cũng xem được.

## 15. Quyết định của chủ dự án

Chủ dự án chấp nhận **toàn bộ** phương án ở cột "Quyết định" (10/12/2026).

| Mã  | Câu hỏi                                                                         | Quyết định                                                                                                |
| --- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Q01 | Đưa tích hợp Meet vào phạm vi (ngoài SRS V1)? Làm khi nào?                      | Đưa vào, làm **sau khi M04 hoàn thành**, trước M05. Đặt cờ tắt mặc định.                                  |
| Q02 | Một phòng Meet cho cả lớp hay mỗi buổi một phòng?                               | Mặc định cả lớp (link cố định); vẫn cho tạo phòng riêng từng buổi.                                        |
| Q03 | Tài khoản Google kết nối có được khác tài khoản đăng nhập?                      | **Có** (GM-D01). Chủ dự án đã nêu nhu cầu ngày 10/12/2026.                                                |
| Q04 | Tự tạo link Meet cho buổi trực tuyến còn thiếu link (thay vì chỉ nhắc)?         | Chưa làm ở giai đoạn 1; giữ nhắc thiếu link 60 phút của M03.                                              |
| Q05 | Chế độ vào phòng (ai được vào thẳng không cần chủ phòng duyệt)?                 | Giữ mặc định của Google (người ngoài tổ chức phải được chủ phòng cho vào), vì link có thể bị chuyển tiếp. |
| Q06 | Ai đăng ký Google Cloud project, xác minh ứng dụng, tên miền, trang chính sách? | Chủ dự án, trước khi bật cờ production; spike GM-00 dùng chế độ Testing.                                  |
