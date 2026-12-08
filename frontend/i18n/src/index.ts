import type { Locale } from "@qllh/domain";

export const messages = {
  vi: {
    brand: "Lớp nhỏ",
    note: "Không gian dạy và học Việt–Trung.",
    theme: "Giao diện",
    light: "Sáng",
    dark: "Tối",
    system: "Theo thiết bị",
    language: "Ngôn ngữ",

    // Portals
    portalStudent: "Học viên",
    portalTeacher: "Giáo viên",
    portalAdmin: "Quản trị",

    // Login
    login: "Đăng nhập",
    loginStudentTitle: "Đăng nhập học viên",
    loginTeacherTitle: "Đăng nhập giáo viên",
    loginAdminTitle: "Đăng nhập quản trị",
    loginStudentDesc: "Đăng nhập bằng tài khoản học viên của bạn.",
    loginTeacherDesc: "Đăng nhập bằng tài khoản giáo viên của bạn.",
    loginAdminDesc: "Cổng quản trị hệ thống. Yêu cầu xác thực hai lớp (TOTP).",
    email: "Email",
    emailPlaceholder: "ban@example.com",
    password: "Mật khẩu",
    passwordHint: "12–24 ký tự",
    confirmPassword: "Xác nhận mật khẩu",
    rememberMe: "Ghi nhớ đăng nhập 30 ngày",
    orContinueWith: "hoặc",
    signInGoogle: "Tiếp tục với Google",
    adminTotpNotice:
      "Sau khi đăng nhập bằng mật khẩu, quản trị viên sẽ được yêu cầu xác minh mã TOTP.",

    // Session cap
    devices: "Đã đạt giới hạn 5 thiết bị. Hãy thu hồi một phiên để tiếp tục:",
    revoke: "Thu hồi",
    unknownDevice: "Thiết bị chưa xác định",

    // Invite-only & activation links
    haveAccount: "Đã có tài khoản?",
    haveInviteCode: "Có mã kích hoạt từ lời mời?",
    activateLink: "Kích hoạt tài khoản",
    activateAdminLink: "Kích hoạt quản trị viên",

    // Activation
    activateTitle: "Kích hoạt tài khoản",
    activateSubtitle:
      "Nhập mã kích hoạt từ email lời mời để hoàn tất thiết lập tài khoản giáo viên.",
    activateAdminTitle: "Kích hoạt quản trị viên",
    activateAdminSubtitle:
      "Thiết lập mật khẩu cho tài khoản quản trị. Sau khi đăng nhập cần bật TOTP.",
    activationToken: "Mã kích hoạt",
    activationTokenPlaceholder: "Dán mã từ đường dẫn kích hoạt",
    name: "Họ và tên",
    namePlaceholder: "Nguyễn Văn A",
    phone: "Số điện thoại",
    phonePlaceholder: "+84 901 234 567",
    timezone: "Múi giờ",
    activate: "Kích hoạt tài khoản",
    activationDone: "Tài khoản đã được kích hoạt. Bạn có thể đăng nhập ngay.",

    // Two-factor
    totpSetupTitle: "Thiết lập xác thực hai lớp (TOTP)",
    totpRequired: "Quản trị viên bắt buộc bật TOTP sau lần đăng nhập đầu tiên.",
    totpChallengeTitle: "Xác minh hai lớp (TOTP)",
    totpChallengeSubtitle:
      "Nhập mã 6 chữ số từ ứng dụng xác thực của bạn để hoàn tất đăng nhập.",
    totpSetup: "Tạo mã TOTP",
    totpCode: "Mã xác thực 6 số",
    verify: "Xác minh",
    recoveryCodes: "Mã khôi phục — hãy lưu ngoại tuyến ngay",

    // Post-login minimal placeholder
    accountSignedInTitle: "Đã đăng nhập",
    accountSignedInSubtitle:
      "Giao diện chi tiết bên trong các cổng sẽ được thiết kế ở giai đoạn tiếp theo.",
    logout: "Đăng xuất",
    backToLogin: "Quay lại đăng nhập",
    backHome: "Về trang chủ",
    notFoundTitle: "Không tìm thấy trang",
    notFoundDesc: "Đường dẫn bạn truy cập không tồn tại hoặc đã thay đổi.",
    error: "Chưa thể thực hiện. Vui lòng kiểm tra thông tin và thử lại.",
    retry: "Thử lại",
  },
  en: {
    brand: "Small Class",
    note: "Vietnamese–Chinese teaching and learning space.",
    theme: "Appearance",
    light: "Light",
    dark: "Dark",
    system: "System",
    language: "Language",

    // Portals
    portalStudent: "Student",
    portalTeacher: "Teacher",
    portalAdmin: "Admin",

    // Login
    login: "Sign in",
    loginStudentTitle: "Student sign in",
    loginTeacherTitle: "Teacher sign in",
    loginAdminTitle: "Administrator sign in",
    loginStudentDesc: "Sign in with your student account.",
    loginTeacherDesc: "Sign in with your teacher account.",
    loginAdminDesc: "System administration portal. Requires TOTP two-factor.",
    email: "Email",
    emailPlaceholder: "you@example.com",
    password: "Password",
    passwordHint: "12–24 characters",
    confirmPassword: "Confirm password",
    rememberMe: "Keep me signed in for 30 days",
    orContinueWith: "or",
    signInGoogle: "Continue with Google",
    adminTotpNotice:
      "After password sign-in, administrators will be prompted for a TOTP code.",

    // Session cap
    devices: "Maximum 5 active sessions reached. Revoke one to continue:",
    revoke: "Revoke",
    unknownDevice: "Unknown device",

    // Invite-only & activation links
    haveAccount: "Already have an account?",
    haveInviteCode: "Have an invitation token?",
    activateLink: "Activate account",
    activateAdminLink: "Activate admin account",

    // Activation
    activateTitle: "Activate account",
    activateSubtitle:
      "Enter the activation token from your invitation email to finish setting up your teacher account.",
    activateAdminTitle: "Activate administrator",
    activateAdminSubtitle:
      "Set a password for the administrator account. TOTP setup is required after sign-in.",
    activationToken: "Activation token",
    activationTokenPlaceholder: "Paste the token from your activation link",
    name: "Full name",
    namePlaceholder: "Jane Nguyen",
    phone: "Phone number",
    phonePlaceholder: "+84 901 234 567",
    timezone: "Time zone",
    activate: "Activate account",
    activationDone: "Account activated. You can now sign in.",

    // Two-factor
    totpSetupTitle: "Set up two-factor authentication (TOTP)",
    totpRequired: "Administrators must enable TOTP after the first sign-in.",
    totpChallengeTitle: "Two-factor verification",
    totpChallengeSubtitle:
      "Enter the 6-digit code from your authenticator app to continue.",
    totpSetup: "Generate TOTP secret",
    totpCode: "6-digit code",
    verify: "Verify",
    recoveryCodes: "Recovery codes — store these offline now",

    // Post-login minimal placeholder
    accountSignedInTitle: "Signed in",
    accountSignedInSubtitle:
      "Detailed portal screens will be designed in the next stage.",
    logout: "Sign out",
    backToLogin: "Back to sign in",
    backHome: "Back to home",
    notFoundTitle: "Page not found",
    notFoundDesc: "The page you requested does not exist or has been moved.",
    error:
      "The action could not be completed. Please check your details and try again.",
    retry: "Try again",
  },
  "zh-CN": {
    brand: "小课堂",
    note: "越中教学与学习空间。",
    theme: "外观",
    light: "浅色",
    dark: "深色",
    system: "跟随系统",
    language: "语言",

    // Portals
    portalStudent: "学员",
    portalTeacher: "教师",
    portalAdmin: "管理员",

    // Login
    login: "登录",
    loginStudentTitle: "学员登录",
    loginTeacherTitle: "教师登录",
    loginAdminTitle: "管理员登录",
    loginStudentDesc: "使用学员账号登录。",
    loginTeacherDesc: "使用教师账号登录。",
    loginAdminDesc: "系统管理入口，需要启用 TOTP 两步验证。",
    email: "邮箱",
    emailPlaceholder: "you@example.com",
    password: "密码",
    passwordHint: "12–24 个字符",
    confirmPassword: "确认密码",
    rememberMe: "保持登录 30 天",
    orContinueWith: "或",
    signInGoogle: "使用 Google 继续",
    adminTotpNotice: "使用密码登录后，管理员需要输入 TOTP 验证码。",

    // Session cap
    devices: "已达到 5 台设备登录上限，请先撤销一个会话：",
    revoke: "撤销",
    unknownDevice: "未知设备",

    // Invite-only & activation links
    haveAccount: "已有账号？",
    haveInviteCode: "收到邀请激活码？",
    activateLink: "激活账号",
    activateAdminLink: "激活管理员账号",

    // Activation
    activateTitle: "激活账号",
    activateSubtitle: "输入邀请邮件中的激活码，完成教师账号设置。",
    activateAdminTitle: "激活管理员账号",
    activateAdminSubtitle: "为管理员账号设置密码，登录后需启用 TOTP 验证。",
    activationToken: "激活码",
    activationTokenPlaceholder: "粘贴激活链接中的激活码",
    name: "姓名",
    namePlaceholder: "张明",
    phone: "手机号",
    phonePlaceholder: "+84 901 234 567",
    timezone: "时区",
    activate: "激活账号",
    activationDone: "账号已激活，现在可以登录。",

    // Two-factor
    totpSetupTitle: "设置两步验证 (TOTP)",
    totpRequired: "管理员首次登录后必须启用 TOTP。",
    totpChallengeTitle: "两步验证 (TOTP)",
    totpChallengeSubtitle: "请输入验证器应用生成的 6 位数字验证码。",
    totpSetup: "生成 TOTP 密钥",
    totpCode: "6 位验证码",
    verify: "验证",
    recoveryCodes: "恢复码——请立即离线保存",

    // Post-login minimal placeholder
    accountSignedInTitle: "已登录",
    accountSignedInSubtitle: "各入口的内部详细界面将在下一阶段设计。",
    logout: "退出登录",
    backToLogin: "返回登录",
    backHome: "返回首页",
    notFoundTitle: "页面未找到",
    notFoundDesc: "您访问的页面不存在或已被移动。",
    error: "操作未完成，请检查信息后重试。",
    retry: "重试",
  },
} as const;

export type MessageKey = keyof typeof messages.vi;

export function dictionary(locale: Locale) {
  return messages[locale];
}
