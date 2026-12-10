/**
 * Chuỗi tích hợp Google Meet giai đoạn 1 (thiết kế
 * docs/02-tong-quan/google-meet-thiet-ke-chi-tiet.md, mục 9): thẻ Tích hợp
 * của workspace, nút tạo link Meet, thẻ Admin, thông báo và mã lỗi
 * (`integrationErrorCodes` ở @qllh/domain). Khóa phải có đủ vi/en/zh-CN.
 */
export const integrationMessages = {
  vi: {
    workspaceTabIntegrations: "Tích hợp",
    googleMeetCardTitle: "Google Meet",
    googleMeetCardDesc:
      "Tạo phòng Google Meet cho lớp và buổi học ngay trong QLLH, không cần mở Google Calendar.",
    googleMeetStateUnavailable: "Chưa sẵn sàng",
    googleMeetStateNotConnected: "Chưa kết nối",
    googleMeetStateConnected: "Đã kết nối",
    googleMeetStateNeedsReconnect: "Cần kết nối lại",
    googleMeetUnavailableEnv:
      "Chưa cấu hình trên máy chủ. Liên hệ quản trị viên để bật tích hợp Google.",
    googleMeetUnavailableDisabled:
      "Quản trị viên đang tắt tích hợp Google Meet. Bạn vẫn dán link họp thủ công được.",
    googleMeetNotConnectedHint:
      "Kết nối tài khoản Google (cá nhân hoặc Google Workspace) để tạo link Meet bằng một nút bấm.",
    googleMeetConnectedAs: "Tài khoản: {email}",
    googleMeetConnectedSince: "Kết nối từ {date}",
    googleMeetNeedsReconnectHint:
      "Google đã thu hồi hoặc hết hạn quyền. Link đã tạo vẫn dùng được; kết nối lại để tạo link mới.",
    googleMeetDiffersFromLogin:
      "Tài khoản Google này khác email đăng nhập QLLH. Hãy vào Meet bằng {email} để làm chủ phòng.",
    googleMeetPrivacy:
      "QLLH chỉ xin quyền tạo phòng họp và đọc địa chỉ email của tài khoản Google — không đọc lịch, thư hay Drive. Token được mã hóa ở máy chủ, không bao giờ gửi về trình duyệt.",
    googleMeetConnect: "Kết nối Google",
    googleMeetReconnect: "Kết nối lại",
    googleMeetChangeAccount: "Đổi tài khoản",
    googleMeetConnecting: "Đang chờ Google…",
    googleMeetConnected: "Đã kết nối Google.",
    googleMeetRedirecting: "Đang chuyển sang Google…",
    googleMeetDisconnect: "Ngắt kết nối",
    googleMeetDisconnectTitle: "Ngắt kết nối Google?",
    googleMeetDisconnectBody:
      "QLLH sẽ thu hồi quyền ở Google và xóa token. Các link Meet đã tạo vẫn giữ nguyên; bạn không tạo được link mới cho tới khi kết nối lại.",
    googleMeetDisconnected: "Đã ngắt kết nối Google.",
    googleMeetRevokeFailed:
      "Đã xóa token ở QLLH nhưng chưa thu hồi được ở Google. Bạn có thể tự gỡ quyền trong trang Bảo mật tài khoản Google.",
    googleMeetLoadFailed: "Không tải được trạng thái kết nối Google.",
    meetCreate: "Tạo link Google Meet",
    meetCreating: "Đang tạo phòng…",
    meetConnectTitle: "Kết nối Google để tạo link Meet",
    meetConnectBody:
      "Phòng được tạo bằng tài khoản Google của bạn. QLLH chỉ xin quyền tạo phòng họp — không đọc lịch, thư hay Drive. Thông tin đang nhập được giữ nguyên.",
    meetReconnectBody:
      "Kết nối Google đã hết hiệu lực. Kết nối lại để tạo link mới; các link đã tạo vẫn dùng được.",
    meetReplaceTitle: "Thay link hiện tại?",
    meetReplaceBody:
      "Link đang dùng sẽ được thay bằng một phòng Google Meet mới. Phòng cũ không bị xóa ở Google.",
    meetReplacePublished:
      'Buổi đã công bố: học viên nhận thông báo "link học đã cập nhật" (không kèm link).',
    meetReplaceConfirm: "Tạo phòng mới",
    meetCreated: "Đã tạo link Google Meet.",
    meetSourceLabel: "Google Meet · {email}",
    meetSourceLabelNoEmail: "Google Meet",
    meetCopy: "Sao chép link",
    meetCopied: "Đã sao chép link.",
    meetOpen: "Mở Meet",
    meetSaveFirst:
      "Lưu hoặc hủy thay đổi đang sửa trước khi tạo link Google Meet.",
    meetCreateAfterSave:
      "Lưu lớp xong, bạn có thể tạo link Google Meet trong Cài đặt lớp.",
    meetApplyTitle: "Dùng link mới cho các buổi sắp tới?",
    meetApplyBody:
      "{count} buổi sắp tới đang theo link mặc định của lớp. Áp dụng để các buổi này dùng phòng Meet mới; buổi đã đặt link riêng giữ nguyên.",
    meetApplyConfirm: "Áp dụng cho {count} buổi",
    meetApplySkip: "Để sau",
    meetApplied: "Đã cập nhật link cho {count} buổi.",
    meetLessonLinkTitle: "Link học trực tuyến",
    meetLessonNoLink: "Buổi này chưa có link học.",
    meetLessonManualLink: "Link nhập tay",
    meetLessonEditFirst:
      "Lưu hoặc hủy thay đổi trong hộp này trước khi tạo link Google Meet.",
    adminMeetTitle: "Tích hợp Google Meet",
    adminMeetDescription:
      "Bật nút tạo link Meet cho mọi workspace và giới hạn số phòng mỗi giờ. Không hiển thị email hay token của giáo viên.",
    adminMeetConfigured: "Máy chủ đã cấu hình OAuth client",
    adminMeetNotConfigured:
      "Thiếu GOOGLE_INTEGRATION_* trong backend/.env — nút tạo link bị ẩn.",
    adminMeetActive: "Workspace đang kết nối",
    adminMeetNeedsReconnect: "Cần kết nối lại",
    adminMeetOn: "Đang bật",
    adminMeetOff: "Đang tắt",
    adminMeetTurnOn: "Bật Google Meet",
    adminMeetTurnOff: "Tắt Google Meet",
    adminMeetTurnOnDesc:
      'Giáo viên thấy thẻ Tích hợp và nút "Tạo link Google Meet" (khi máy chủ đã cấu hình OAuth client).',
    adminMeetTurnOffDesc:
      "Ẩn nút tạo link với mọi workspace. Kết nối và link đã tạo giữ nguyên.",
    settingMeetPerHour: "Số phòng Meet tối đa mỗi giờ (mỗi workspace)",
    integrationNotify_lesson_link_updated:
      "Lớp {className} đã cập nhật link học trực tuyến cho {count} buổi.",
    integrationNotify_google_reconnect_required:
      "Kết nối Google Meet đã hết hiệu lực. Kết nối lại để tạo link mới.",
    err_GOOGLE_NOT_CONFIGURED: "Tích hợp Google Meet chưa sẵn sàng.",
    err_GOOGLE_NOT_CONNECTED:
      "Chưa kết nối Google. Hãy kết nối để tạo link Meet.",
    err_GOOGLE_RECONNECT_REQUIRED:
      "Kết nối Google đã hết hiệu lực. Hãy kết nối lại.",
    err_GOOGLE_SCOPE_MISSING:
      "Bạn chưa cấp quyền tạo phòng họp. Hãy kết nối lại và giữ dấu chọn quyền Google Meet.",
    err_GOOGLE_STATE_INVALID:
      "Phiên kết nối Google đã hết hạn hoặc không hợp lệ. Hãy thử lại.",
    err_GOOGLE_MEET_NOT_ALLOWED:
      "Tài khoản Google này không được phép tạo phòng Meet (quản trị Google Workspace có thể đã chặn).",
    err_GOOGLE_RATE_LIMITED:
      "Tạo phòng quá nhiều trong thời gian ngắn. Hãy thử lại sau ít phút.",
    err_GOOGLE_UNAVAILABLE:
      "Google đang không phản hồi. Hãy thử lại sau; link hiện tại không đổi.",
    err_GOOGLE_CONNECT_FAILED: "Không kết nối được Google. Hãy thử lại.",
    err_GOOGLE_CONNECT_CANCELLED: "Đã hủy kết nối Google.",
    err_MEETING_LINK_EXISTS:
      "Đã có link học. Xác nhận nếu muốn thay bằng phòng mới.",
    err_LESSON_NOT_ONLINE: "Chỉ tạo link cho lớp hoặc buổi học trực tuyến.",
  },
  en: {
    workspaceTabIntegrations: "Integrations",
    googleMeetCardTitle: "Google Meet",
    googleMeetCardDesc:
      "Create Google Meet rooms for classes and lessons right inside QLLH, without opening Google Calendar.",
    googleMeetStateUnavailable: "Unavailable",
    googleMeetStateNotConnected: "Not connected",
    googleMeetStateConnected: "Connected",
    googleMeetStateNeedsReconnect: "Reconnect needed",
    googleMeetUnavailableEnv:
      "Not configured on the server. Ask an administrator to enable the Google integration.",
    googleMeetUnavailableDisabled:
      "An administrator has turned off the Google Meet integration. You can still paste meeting links manually.",
    googleMeetNotConnectedHint:
      "Connect a Google account (personal or Google Workspace) to create Meet links with one click.",
    googleMeetConnectedAs: "Account: {email}",
    googleMeetConnectedSince: "Connected since {date}",
    googleMeetNeedsReconnectHint:
      "Google revoked or expired the permission. Existing links keep working; reconnect to create new ones.",
    googleMeetDiffersFromLogin:
      "This Google account differs from your QLLH sign-in email. Join Meet as {email} to be the room host.",
    googleMeetPrivacy:
      "QLLH only asks to create meeting rooms and read your Google account email — it never reads your calendar, mail or Drive. Tokens are encrypted on the server and never sent to the browser.",
    googleMeetConnect: "Connect Google",
    googleMeetReconnect: "Reconnect",
    googleMeetChangeAccount: "Change account",
    googleMeetConnecting: "Waiting for Google…",
    googleMeetConnected: "Google connected.",
    googleMeetRedirecting: "Redirecting to Google…",
    googleMeetDisconnect: "Disconnect",
    googleMeetDisconnectTitle: "Disconnect Google?",
    googleMeetDisconnectBody:
      "QLLH will revoke access at Google and delete the token. Meet links already created stay; you cannot create new ones until you reconnect.",
    googleMeetDisconnected: "Google disconnected.",
    googleMeetRevokeFailed:
      "The token was deleted in QLLH but Google did not confirm the revocation. You can remove access in your Google Account security page.",
    googleMeetLoadFailed: "Could not load the Google connection status.",
    meetCreate: "Create Google Meet link",
    meetCreating: "Creating room…",
    meetConnectTitle: "Connect Google to create Meet links",
    meetConnectBody:
      "Rooms are created with your Google account. QLLH only asks to create meeting rooms — no calendar, mail or Drive access. What you have typed is kept.",
    meetReconnectBody:
      "Your Google connection expired. Reconnect to create new links; links already created keep working.",
    meetReplaceTitle: "Replace the current link?",
    meetReplaceBody:
      "The current link will be replaced with a new Google Meet room. The old room is not deleted at Google.",
    meetReplacePublished:
      'This lesson is published: students get a "link updated" notification (without the link).',
    meetReplaceConfirm: "Create new room",
    meetCreated: "Google Meet link created.",
    meetSourceLabel: "Google Meet · {email}",
    meetSourceLabelNoEmail: "Google Meet",
    meetCopy: "Copy link",
    meetCopied: "Link copied.",
    meetOpen: "Open Meet",
    meetSaveFirst:
      "Save or discard your current changes before creating a Google Meet link.",
    meetCreateAfterSave:
      "After saving the class you can create a Google Meet link in Class settings.",
    meetApplyTitle: "Use the new link for upcoming lessons?",
    meetApplyBody:
      "{count} upcoming lessons follow the class default link. Apply to move them to the new Meet room; lessons with their own link stay unchanged.",
    meetApplyConfirm: "Apply to {count} lessons",
    meetApplySkip: "Not now",
    meetApplied: "Updated the link for {count} lessons.",
    meetLessonLinkTitle: "Online lesson link",
    meetLessonNoLink: "This lesson has no link yet.",
    meetLessonManualLink: "Manual link",
    meetLessonEditFirst:
      "Save or discard the changes in this dialog before creating a Google Meet link.",
    adminMeetTitle: "Google Meet integration",
    adminMeetDescription:
      "Turn the Meet link button on for all workspaces and cap rooms per hour. Teacher emails and tokens are never shown.",
    adminMeetConfigured: "OAuth client configured on the server",
    adminMeetNotConfigured:
      "GOOGLE_INTEGRATION_* missing in backend/.env — the button is hidden.",
    adminMeetActive: "Connected workspaces",
    adminMeetNeedsReconnect: "Reconnect needed",
    adminMeetOn: "On",
    adminMeetOff: "Off",
    adminMeetTurnOn: "Turn on Google Meet",
    adminMeetTurnOff: "Turn off Google Meet",
    adminMeetTurnOnDesc:
      'Teachers see the Integrations card and the "Create Google Meet link" button (when the OAuth client is configured).',
    adminMeetTurnOffDesc:
      "Hide the button for every workspace. Connections and links already created stay.",
    settingMeetPerHour: "Max Meet rooms per hour (per workspace)",
    integrationNotify_lesson_link_updated:
      "Class {className} updated the online link for {count} lessons.",
    integrationNotify_google_reconnect_required:
      "Your Google Meet connection expired. Reconnect to create new links.",
    err_GOOGLE_NOT_CONFIGURED: "The Google Meet integration is not available.",
    err_GOOGLE_NOT_CONNECTED:
      "Google is not connected. Connect it to create Meet links.",
    err_GOOGLE_RECONNECT_REQUIRED:
      "Your Google connection expired. Please reconnect.",
    err_GOOGLE_SCOPE_MISSING:
      "You did not grant permission to create meetings. Reconnect and keep the Google Meet permission checked.",
    err_GOOGLE_STATE_INVALID:
      "The Google connection session expired or is invalid. Please try again.",
    err_GOOGLE_MEET_NOT_ALLOWED:
      "This Google account is not allowed to create Meet rooms (your Google Workspace admin may have blocked it).",
    err_GOOGLE_RATE_LIMITED:
      "Too many rooms created in a short time. Try again in a few minutes.",
    err_GOOGLE_UNAVAILABLE:
      "Google is not responding. Try again later; the current link is unchanged.",
    err_GOOGLE_CONNECT_FAILED: "Could not connect Google. Please try again.",
    err_GOOGLE_CONNECT_CANCELLED: "Google connection cancelled.",
    err_MEETING_LINK_EXISTS:
      "A link already exists. Confirm to replace it with a new room.",
    err_LESSON_NOT_ONLINE:
      "Links can only be created for online classes or lessons.",
  },
  "zh-CN": {
    workspaceTabIntegrations: "集成",
    googleMeetCardTitle: "Google Meet",
    googleMeetCardDesc:
      "在 QLLH 内直接为班级和课次创建 Google Meet 会议室，无需打开 Google 日历。",
    googleMeetStateUnavailable: "暂不可用",
    googleMeetStateNotConnected: "未连接",
    googleMeetStateConnected: "已连接",
    googleMeetStateNeedsReconnect: "需要重新连接",
    googleMeetUnavailableEnv: "服务器尚未配置。请联系管理员开启 Google 集成。",
    googleMeetUnavailableDisabled:
      "管理员已关闭 Google Meet 集成。你仍可手动粘贴会议链接。",
    googleMeetNotConnectedHint:
      "连接 Google 账号（个人或 Google Workspace），一键创建 Meet 链接。",
    googleMeetConnectedAs: "账号：{email}",
    googleMeetConnectedSince: "连接于 {date}",
    googleMeetNeedsReconnectHint:
      "Google 已撤销或使授权过期。已创建的链接仍可使用；重新连接后才能创建新链接。",
    googleMeetDiffersFromLogin:
      "此 Google 账号与 QLLH 登录邮箱不同。请用 {email} 进入 Meet 以成为会议室主持人。",
    googleMeetPrivacy:
      "QLLH 只申请创建会议室和读取 Google 账号邮箱的权限——不会读取日历、邮件或云端硬盘。令牌在服务器加密保存，绝不发送到浏览器。",
    googleMeetConnect: "连接 Google",
    googleMeetReconnect: "重新连接",
    googleMeetChangeAccount: "更换账号",
    googleMeetConnecting: "正在等待 Google…",
    googleMeetConnected: "已连接 Google。",
    googleMeetRedirecting: "正在跳转到 Google…",
    googleMeetDisconnect: "断开连接",
    googleMeetDisconnectTitle: "断开 Google 连接？",
    googleMeetDisconnectBody:
      "QLLH 将在 Google 撤销授权并删除令牌。已创建的 Meet 链接保持不变；重新连接前无法创建新链接。",
    googleMeetDisconnected: "已断开 Google 连接。",
    googleMeetRevokeFailed:
      "QLLH 已删除令牌，但 Google 未确认撤销。你可以在 Google 账号安全页面自行移除授权。",
    googleMeetLoadFailed: "无法加载 Google 连接状态。",
    meetCreate: "创建 Google Meet 链接",
    meetCreating: "正在创建会议室…",
    meetConnectTitle: "连接 Google 以创建 Meet 链接",
    meetConnectBody:
      "会议室使用你的 Google 账号创建。QLLH 只申请创建会议室的权限——不访问日历、邮件或云端硬盘。已填写的内容会保留。",
    meetReconnectBody:
      "Google 连接已失效。重新连接后可创建新链接；已创建的链接仍可使用。",
    meetReplaceTitle: "替换当前链接？",
    meetReplaceBody:
      "当前链接将被新的 Google Meet 会议室替换。旧会议室不会在 Google 中删除。",
    meetReplacePublished:
      "该课次已发布：学员会收到“链接已更新”通知（不含链接）。",
    meetReplaceConfirm: "创建新会议室",
    meetCreated: "已创建 Google Meet 链接。",
    meetSourceLabel: "Google Meet · {email}",
    meetSourceLabelNoEmail: "Google Meet",
    meetCopy: "复制链接",
    meetCopied: "已复制链接。",
    meetOpen: "打开 Meet",
    meetSaveFirst: "请先保存或放弃当前修改，再创建 Google Meet 链接。",
    meetCreateAfterSave: "保存班级后，可在班级设置中创建 Google Meet 链接。",
    meetApplyTitle: "让即将上课的课次使用新链接？",
    meetApplyBody:
      "有 {count} 个即将上课的课次沿用班级默认链接。应用后这些课次将使用新的 Meet 会议室；已单独设置链接的课次保持不变。",
    meetApplyConfirm: "应用到 {count} 个课次",
    meetApplySkip: "稍后",
    meetApplied: "已更新 {count} 个课次的链接。",
    meetLessonLinkTitle: "在线上课链接",
    meetLessonNoLink: "该课次还没有链接。",
    meetLessonManualLink: "手动填写的链接",
    meetLessonEditFirst:
      "请先保存或放弃此对话框中的修改，再创建 Google Meet 链接。",
    adminMeetTitle: "Google Meet 集成",
    adminMeetDescription:
      "为所有工作区开启 Meet 链接按钮，并限制每小时创建的会议室数量。不会显示教师的邮箱或令牌。",
    adminMeetConfigured: "服务器已配置 OAuth 客户端",
    adminMeetNotConfigured:
      "backend/.env 缺少 GOOGLE_INTEGRATION_*——按钮已隐藏。",
    adminMeetActive: "已连接的工作区",
    adminMeetNeedsReconnect: "需要重新连接",
    adminMeetOn: "已开启",
    adminMeetOff: "已关闭",
    adminMeetTurnOn: "开启 Google Meet",
    adminMeetTurnOff: "关闭 Google Meet",
    adminMeetTurnOnDesc:
      "教师可看到“集成”卡片和“创建 Google Meet 链接”按钮（需服务器已配置 OAuth 客户端）。",
    adminMeetTurnOffDesc: "对所有工作区隐藏按钮。已有连接和链接保持不变。",
    settingMeetPerHour: "每小时最多创建的 Meet 会议室（每个工作区）",
    integrationNotify_lesson_link_updated:
      "班级 {className} 已更新 {count} 个课次的在线上课链接。",
    integrationNotify_google_reconnect_required:
      "Google Meet 连接已失效。请重新连接以创建新链接。",
    err_GOOGLE_NOT_CONFIGURED: "Google Meet 集成暂不可用。",
    err_GOOGLE_NOT_CONNECTED: "尚未连接 Google。请先连接以创建 Meet 链接。",
    err_GOOGLE_RECONNECT_REQUIRED: "Google 连接已失效，请重新连接。",
    err_GOOGLE_SCOPE_MISSING:
      "你未授予创建会议的权限。请重新连接并保持勾选 Google Meet 权限。",
    err_GOOGLE_STATE_INVALID: "Google 连接会话已过期或无效，请重试。",
    err_GOOGLE_MEET_NOT_ALLOWED:
      "此 Google 账号无权创建 Meet 会议室（可能已被 Google Workspace 管理员禁止）。",
    err_GOOGLE_RATE_LIMITED: "短时间内创建的会议室过多，请几分钟后再试。",
    err_GOOGLE_UNAVAILABLE: "Google 暂无响应，请稍后再试；当前链接不变。",
    err_GOOGLE_CONNECT_FAILED: "无法连接 Google，请重试。",
    err_GOOGLE_CONNECT_CANCELLED: "已取消连接 Google。",
    err_MEETING_LINK_EXISTS: "已有上课链接。如需替换为新会议室，请确认。",
    err_LESSON_NOT_ONLINE: "只能为在线班级或课次创建链接。",
  },
} as const;
