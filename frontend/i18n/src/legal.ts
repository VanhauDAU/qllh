/**
 * Trang chính sách bảo mật công khai (/chinh-sach-bao-mat). Google yêu cầu
 * link này trước khi đưa ứng dụng OAuth Google Meet sang "In production"
 * (ADR 0008). Nội dung phải khớp cách hệ thống xử lý dữ liệu thật; sửa
 * hành vi dữ liệu thì cập nhật lại các đoạn ở đây và ngày cập nhật.
 *
 * Định dạng thân mục: mỗi dòng là một đoạn; dòng bắt đầu bằng "- " là một
 * gạch đầu dòng (xem `LegalText` ở frontend/src/app/chinh-sach-bao-mat).
 * Khóa phải có đủ vi/en/zh-CN.
 */
export const legalMessages = {
  vi: {
    privacyTitle: "Chính sách bảo mật",
    privacyFooterLink: "Chính sách bảo mật",
    privacyUpdated: "Cập nhật lần cuối: {date}",
    privacyIntro:
      "BichTaiEDU (eduvh.click) là hệ thống quản lý lớp học dành cho giáo viên, học viên và quản trị viên. Chính sách này cho biết chúng tôi thu thập dữ liệu nào, dùng để làm gì, lưu ở đâu và bạn có những quyền gì.",
    privacyCollectTitle: "1. Dữ liệu chúng tôi thu thập",
    privacyCollectBody:
      "- Tài khoản: họ tên, email, số điện thoại, ảnh đại diện, vai trò, ngôn ngữ và giao diện bạn chọn.\n- Học tập: đơn đăng ký, lớp học, lịch học, điểm danh, báo vắng, tài liệu do giáo viên đưa lên và nhận xét buổi học của giáo viên.\n- Thông tin liên hệ người giám hộ và link học trực tuyến được mã hóa trước khi lưu.\n- Kỹ thuật: phiên đăng nhập, loại thiết bị và trình duyệt, địa chỉ IP (chỉ dùng cho bảo mật và chống lạm dụng), nhật ký các thao tác quan trọng.",
    privacyGoogleTitle: "2. Dữ liệu nhận từ Google",
    privacyGoogleBody:
      "Đăng nhập bằng Google (tùy chọn): chúng tôi nhận tên, email và ảnh hồ sơ cơ bản để đăng nhập vào tài khoản đã có.\nKết nối Google Meet (dành cho giáo viên, tùy chọn): ứng dụng chỉ xin các quyền openid, email và meetings.space.created để:\n- tạo phòng Google Meet cho lớp hoặc buổi học khi giáo viên bấm nút tạo link;\n- hiển thị email của tài khoản Google đã kết nối.\nChúng tôi không đọc lịch, thư, Google Drive hay nội dung cuộc họp. Mã truy cập được mã hóa ở máy chủ và không bao giờ gửi về trình duyệt. Khi giáo viên ngắt kết nối, chúng tôi thu hồi quyền ở Google và xóa mã truy cập.\nViệc BichTaiEDU sử dụng và chuyển giao thông tin nhận từ Google API tuân thủ Chính sách dữ liệu người dùng của Google API Services, bao gồm các yêu cầu về Sử dụng giới hạn (Limited Use). Dữ liệu từ Google không được bán, không dùng cho quảng cáo và không dùng để huấn luyện mô hình AI.",
    privacyUseTitle: "3. Mục đích sử dụng",
    privacyUseBody:
      "- Vận hành lớp học: tuyển sinh, xếp lịch, điểm danh, chia sẻ tài liệu.\n- Gửi email cần thiết như kích hoạt tài khoản, đặt lại mật khẩu, kết quả đơn đăng ký, thông báo hủy hoặc đổi giờ buổi học.\n- Bảo vệ tài khoản: phát hiện đăng nhập bất thường, giới hạn số lần thử, ghi nhật ký kiểm tra.\nChúng tôi không bán dữ liệu cá nhân và không dùng dữ liệu cho quảng cáo.",
    privacyShareTitle: "4. Ai được xem và đơn vị xử lý dữ liệu",
    privacyShareBody:
      "Trong hệ thống, giáo viên chỉ xem dữ liệu của lớp mình phụ trách; học viên chỉ xem dữ liệu của chính mình; quản trị viên xem số liệu vận hành.\nChúng tôi dùng các đơn vị sau để vận hành dịch vụ:\n- Microsoft Azure: máy chủ và cơ sở dữ liệu, đặt tại Malaysia.\n- Cloudflare R2: lưu ảnh và tài liệu ở kho riêng tư, chỉ mở được qua link ký có hạn 5 phút.\n- Resend: gửi email.\n- Google: chỉ khi bạn dùng đăng nhập Google hoặc kết nối Google Meet.\nNgoài ra chúng tôi chỉ cung cấp dữ liệu khi pháp luật yêu cầu.",
    privacySecurityTitle: "5. Bảo mật",
    privacySecurityBody:
      "- Mọi kết nối dùng HTTPS; mật khẩu được băm, không lưu dạng đọc được.\n- Thông tin nhạy cảm và mã truy cập Google được mã hóa AES-256-GCM.\n- Cơ sở dữ liệu phân quyền theo từng bản ghi, mỗi người chỉ truy cập được phần dữ liệu của mình.\n- Tài khoản quản trị bắt buộc xác thực hai lớp.",
    privacyRetentionTitle: "6. Thời gian lưu trữ",
    privacyRetentionBody:
      "- Dữ liệu được giữ trong thời gian tài khoản còn hoạt động.\n- Tệp tải dở hoặc ảnh đã bị thay được tự xóa sau 1 đến 7 ngày.\n- Khi bạn yêu cầu xóa tài khoản, bạn có 30 ngày để hủy yêu cầu; sau đó tài khoản được xóa. Hồ sơ học tập liên quan đến lớp học (như điểm danh) và nhật ký bảo mật có thể được giữ lại khi cần cho lớp học hoặc theo yêu cầu pháp luật.",
    privacyRightsTitle: "7. Quyền của bạn",
    privacyRightsBody:
      "- Xem và sửa hồ sơ trong trang Tài khoản.\n- Tải toàn bộ dữ liệu của mình (Tài khoản → Quyền riêng tư).\n- Yêu cầu xóa tài khoản trong trang Tài khoản.\n- Ngắt kết nối Google Meet trong tab Tích hợp, hoặc gỡ quyền tại myaccount.google.com/permissions.",
    privacyCookiesTitle: "8. Cookie",
    privacyCookiesBody:
      "Chúng tôi chỉ dùng cookie cần thiết: phiên đăng nhập, ngôn ngữ và giao diện. Không dùng cookie quảng cáo hay công cụ theo dõi của bên thứ ba.",
    privacyMinorsTitle: "9. Học viên chưa thành niên",
    privacyMinorsBody:
      "Tài khoản học viên do giáo viên cấp hoặc tạo qua đơn đăng ký. Với học viên chưa thành niên, đơn đăng ký có thông tin liên hệ của người giám hộ; người giám hộ có thể liên hệ chúng tôi để xem hoặc yêu cầu xóa dữ liệu của học viên.",
    privacyChangesTitle: "10. Thay đổi chính sách",
    privacyChangesBody:
      "Khi chính sách thay đổi, chúng tôi cập nhật trang này và ngày cập nhật ở đầu trang. Thay đổi quan trọng sẽ được thông báo trong ứng dụng.",
    privacyContactTitle: "11. Liên hệ",
    privacyContactBody:
      "Mọi câu hỏi hoặc yêu cầu về dữ liệu cá nhân, vui lòng gửi email tới {email}.",
  },
  en: {
    privacyTitle: "Privacy policy",
    privacyFooterLink: "Privacy policy",
    privacyUpdated: "Last updated: {date}",
    privacyIntro:
      "BichTaiEDU (eduvh.click) is a class management system for teachers, students and administrators. This policy explains what data we collect, why, where it is stored and what rights you have.",
    privacyCollectTitle: "1. Data we collect",
    privacyCollectBody:
      "- Account: name, email, phone number, profile photo, role, chosen language and theme.\n- Learning: applications, classes, schedules, attendance, absence reports, documents uploaded by teachers and teachers' lesson feedback.\n- Guardian contact details and online class links are encrypted before storage.\n- Technical: sign-in sessions, device and browser type, IP address (used only for security and abuse prevention), a log of important actions.",
    privacyGoogleTitle: "2. Data received from Google",
    privacyGoogleBody:
      "Sign in with Google (optional): we receive your name, email and basic profile photo to sign you in to an existing account.\nGoogle Meet connection (teachers, optional): the app only requests the openid, email and meetings.space.created permissions in order to:\n- create a Google Meet room for a class or lesson when the teacher clicks the create-link button;\n- show the email of the connected Google account.\nWe do not read calendars, mail, Google Drive or meeting content. Access tokens are encrypted on the server and never sent to the browser. When a teacher disconnects, we revoke access at Google and delete the tokens.\nBichTaiEDU's use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. Data from Google is not sold, not used for advertising and not used to train AI models.",
    privacyUseTitle: "3. How we use data",
    privacyUseBody:
      "- Running classes: admissions, scheduling, attendance, sharing materials.\n- Sending necessary emails such as account activation, password reset, application results, and lesson cancellation or time-change notices.\n- Protecting accounts: detecting unusual sign-ins, limiting attempts, keeping audit logs.\nWe do not sell personal data and do not use data for advertising.",
    privacyShareTitle: "4. Who can see data and our processors",
    privacyShareBody:
      "Inside the system, teachers only see data for the classes they teach; students only see their own data; administrators see operational figures.\nWe use these providers to run the service:\n- Microsoft Azure: server and database, located in Malaysia.\n- Cloudflare R2: private storage for images and documents, opened only through signed links valid for 5 minutes.\n- Resend: email delivery.\n- Google: only when you use Google sign-in or connect Google Meet.\nOtherwise we only disclose data when required by law.",
    privacySecurityTitle: "5. Security",
    privacySecurityBody:
      "- All connections use HTTPS; passwords are hashed, never stored in readable form.\n- Sensitive details and Google access tokens are encrypted with AES-256-GCM.\n- The database enforces per-record access control, so each person can only reach their own data.\n- Administrator accounts require two-factor authentication.",
    privacyRetentionTitle: "6. Retention",
    privacyRetentionBody:
      "- Data is kept while your account is active.\n- Unfinished uploads and replaced images are deleted automatically after 1 to 7 days.\n- When you request account deletion you have 30 days to cancel; after that the account is deleted. Learning records tied to a class (such as attendance) and security logs may be kept when needed for the class or required by law.",
    privacyRightsTitle: "7. Your rights",
    privacyRightsBody:
      "- View and edit your profile on the Account page.\n- Download all of your data (Account → Privacy).\n- Request account deletion on the Account page.\n- Disconnect Google Meet in the Integrations tab, or remove access at myaccount.google.com/permissions.",
    privacyCookiesTitle: "8. Cookies",
    privacyCookiesBody:
      "We only use necessary cookies: sign-in session, language and theme. No advertising cookies or third-party trackers.",
    privacyMinorsTitle: "9. Students under 18",
    privacyMinorsBody:
      "Student accounts are issued by teachers or created through an application. For students under 18 the application includes a guardian's contact details; guardians can contact us to view or request deletion of the student's data.",
    privacyChangesTitle: "10. Changes",
    privacyChangesBody:
      "When this policy changes we update this page and the date at the top. Significant changes are announced in the app.",
    privacyContactTitle: "11. Contact",
    privacyContactBody:
      "For any question or request about personal data, please email {email}.",
  },
  "zh-CN": {
    privacyTitle: "隐私政策",
    privacyFooterLink: "隐私政策",
    privacyUpdated: "最后更新：{date}",
    privacyIntro:
      "BichTaiEDU（eduvh.click）是面向教师、学员和管理员的班级管理系统。本政策说明我们收集哪些数据、用途、存储位置以及您享有的权利。",
    privacyCollectTitle: "1. 我们收集的数据",
    privacyCollectBody:
      "- 账户：姓名、邮箱、电话、头像、角色、所选语言和主题。\n- 学习：报名申请、班级、课表、考勤、请假、教师上传的资料和老师的课次评语。\n- 监护人联系方式和在线上课链接在存储前加密。\n- 技术信息：登录会话、设备和浏览器类型、IP 地址（仅用于安全和防滥用）、重要操作日志。",
    privacyGoogleTitle: "2. 来自 Google 的数据",
    privacyGoogleBody:
      "使用 Google 登录（可选）：我们获取您的姓名、邮箱和基本头像，用于登录已有账户。\n连接 Google Meet（教师，可选）：应用仅申请 openid、email 和 meetings.space.created 权限，用于：\n- 教师点击创建链接时，为班级或课次创建 Google Meet 会议室；\n- 显示已连接的 Google 账户邮箱。\n我们不读取日历、邮件、Google 云端硬盘或会议内容。访问令牌在服务器端加密，绝不发送到浏览器。教师断开连接时，我们会在 Google 撤销授权并删除令牌。\nBichTaiEDU 对通过 Google API 获取的信息的使用和传输遵守 Google API 服务用户数据政策，包括“有限使用”要求。来自 Google 的数据不会出售、不用于广告，也不用于训练 AI 模型。",
    privacyUseTitle: "3. 数据用途",
    privacyUseBody:
      "- 运营班级：招生、排课、考勤、共享资料。\n- 发送必要邮件，如账户激活、重置密码、申请结果、课次取消或改时间通知。\n- 保护账户：识别异常登录、限制尝试次数、保留审计日志。\n我们不出售个人数据，也不将数据用于广告。",
    privacyShareTitle: "4. 谁能查看数据及数据处理方",
    privacyShareBody:
      "在系统内，教师只能查看自己负责班级的数据；学员只能查看自己的数据；管理员查看运营统计。\n我们使用以下服务商运行服务：\n- Microsoft Azure：服务器和数据库，位于马来西亚。\n- Cloudflare R2：以私有方式存储图片和资料，仅可通过 5 分钟有效的签名链接打开。\n- Resend：发送邮件。\n- Google：仅在您使用 Google 登录或连接 Google Meet 时。\n除此之外，仅在法律要求时提供数据。",
    privacySecurityTitle: "5. 安全",
    privacySecurityBody:
      "- 所有连接使用 HTTPS；密码经过哈希处理，不以可读形式存储。\n- 敏感信息和 Google 访问令牌使用 AES-256-GCM 加密。\n- 数据库按记录控制访问，每个人只能访问自己的数据。\n- 管理员账户必须开启双重验证。",
    privacyRetentionTitle: "6. 保存期限",
    privacyRetentionBody:
      "- 账户有效期间保留数据。\n- 未完成的上传和已替换的图片在 1 至 7 天后自动删除。\n- 申请删除账户后，您有 30 天可以撤销；期满后账户将被删除。与班级相关的学习记录（如考勤）和安全日志可能因班级需要或法律要求而保留。",
    privacyRightsTitle: "7. 您的权利",
    privacyRightsBody:
      "- 在“账户”页面查看和修改个人资料。\n- 下载您的全部数据（账户 → 隐私）。\n- 在“账户”页面申请删除账户。\n- 在“集成”标签页断开 Google Meet，或在 myaccount.google.com/permissions 移除授权。",
    privacyCookiesTitle: "8. Cookie",
    privacyCookiesBody:
      "我们只使用必要的 Cookie：登录会话、语言和主题。不使用广告 Cookie 或第三方跟踪工具。",
    privacyMinorsTitle: "9. 未成年学员",
    privacyMinorsBody:
      "学员账户由教师开通或通过报名申请创建。未成年学员的申请包含监护人联系方式；监护人可联系我们查看或申请删除学员数据。",
    privacyChangesTitle: "10. 政策变更",
    privacyChangesBody:
      "政策变更时，我们会更新本页及页首的更新日期。重要变更会在应用内通知。",
    privacyContactTitle: "11. 联系我们",
    privacyContactBody: "如对个人数据有任何问题或请求，请发送邮件至 {email}。",
  },
} as const;
