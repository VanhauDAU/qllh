/**
 * Chuỗi giao diện cấp tài khoản học viên (ADR 0009, M02 8.11): tạo tài khoản
 * với mật khẩu tạm, xuất/in danh sách, cấp lại, đăng nhập lần đầu.
 * Tiền tố khóa: "m02Accounts" (kết quả lô dùng "m02AdmissionsOutcome_").
 * Mỗi khóa phải có đủ vi/en/zh-CN.
 */
export const m02Accounts = {
  vi: {
    m02AccountsModeCreate: "Tạo tài khoản ngay",
    m02AccountsModeCreateHint:
      "Hệ thống tự tạo mật khẩu tạm và thêm học viên vào lớp ngay.",
    m02AccountsModeInvite: "Chỉ gửi lời mời",
    m02AccountsModeInviteHint:
      "Học viên tự tạo tài khoản bằng link trong email rồi mới vào lớp.",
    m02AccountsCreateDescription:
      "Nhập email học viên. Hệ thống tạo tài khoản với mật khẩu tạm và thêm vào lớp ngay; lần đăng nhập đầu học viên phải đổi mật khẩu.",
    m02AccountsSendEmail: "Gửi email thông tin đăng nhập cho từng học viên",
    m02AccountsSendEmailHint:
      "Mỗi học viên chỉ nhận tài khoản của mình. Bạn vẫn xem và xuất được danh sách sau khi tạo.",
    m02AccountsCreateSubmit: "Tạo tài khoản ({count})",
    m02AccountsCreated: "Đã tạo tài khoản và thêm vào lớp.",
    m02AccountsApproved: "Đã duyệt đơn và thêm vào lớp.",
    m02AccountsResultTitle: "Tài khoản đã sẵn sàng",
    m02AccountsResultDescription:
      "Gửi thông tin đăng nhập cho học viên. Mật khẩu tạm dùng được 7 ngày hoặc tới khi học viên đổi mật khẩu.",
    m02AccountsShareWarning:
      "Ai có danh sách này đều đăng nhập được cho tới khi học viên đổi mật khẩu. Chỉ chia sẻ trong nhóm lớp.",
    m02AccountsColCode: "Mã HV",
    m02AccountsColName: "Họ tên",
    m02AccountsColEmail: "Email đăng nhập",
    m02AccountsColPassword: "Mật khẩu tạm",
    m02AccountsColResult: "Kết quả",
    m02AccountsColStatus: "Trạng thái",
    m02AccountsCopy: "Sao chép",
    m02AccountsCopyRow: "Sao chép thông tin của {name}",
    m02AccountsCopied: "Đã sao chép.",
    m02AccountsCopyAll: "Sao chép tất cả",
    m02AccountsCopyText:
      "{name}\nEmail: {email}\nMật khẩu tạm: {password}\nĐăng nhập: {url}",
    m02AccountsDownloadCsv: "Tải danh sách (CSV)",
    m02AccountsPrint: "In phiếu / chia sẻ",
    m02AccountsDone: "Xong",
    m02AccountsShowPasswords: "Hiện mật khẩu",
    m02AccountsHidePasswords: "Ẩn mật khẩu",
    m02AccountsNoPassword: "—",
    m02AccountsExistingAccount: "Đã có tài khoản, dùng mật khẩu hiện tại",
    m02AdmissionsOutcome_CREATED: "Đã tạo tài khoản và vào lớp",
    m02AdmissionsOutcome_CREATED_PENDING:
      "Đã tạo tài khoản, chưa vào lớp (lời mời vẫn chờ)",
    m02AdmissionsOutcome_ROLE_NOT_ELIGIBLE: "Email thuộc tài khoản giáo viên",
    m02AccountsPanelTitle: "Tài khoản học viên đã cấp",
    m02AccountsPanelHint:
      "Mật khẩu tạm chỉ hiện tới khi học viên đổi mật khẩu hoặc hết hạn 7 ngày.",
    m02AccountsState_ACTIVE: "Chưa đổi mật khẩu",
    m02AccountsState_CHANGED: "Đã đổi mật khẩu",
    m02AccountsState_EXPIRED: "Mật khẩu tạm hết hạn",
    m02AccountsState_REVOKED: "Đã thu hồi",
    m02AccountsValidUntil: "Dùng được tới {date}",
    m02AccountsReissue: "Cấp lại mật khẩu",
    m02AccountsReissueTitle: "Cấp lại mật khẩu cho {name}?",
    m02AccountsReissueDescription:
      "Mật khẩu tạm cũ không dùng được nữa và học viên bị đăng xuất khỏi mọi thiết bị. Mật khẩu mới dùng được 7 ngày.",
    m02AccountsReissued: "Đã cấp mật khẩu tạm mới.",
    m02AccountsActions: "Thao tác",
    m02AccountsPrintPageTitle: "Phiếu tài khoản",
    m02AccountsPrintHeading: "Phiếu tài khoản học viên",
    m02AccountsPrintIntro:
      "Mỗi thẻ dành cho một học viên. In rồi cắt theo đường kẻ, hoặc chụp màn hình gửi riêng cho từng người.",
    m02AccountsPrintButton: "In phiếu",
    m02AccountsPrintBack: "Quay lại lớp",
    m02AccountsPrintEmpty:
      "Lớp không còn mật khẩu tạm nào hiệu lực. Học viên đã đổi mật khẩu hoặc mật khẩu tạm đã hết hạn.",
    m02AccountsCardLogin: "Đăng nhập tại",
    m02AccountsCardNote:
      "Lần đầu đăng nhập, bạn sẽ đặt mật khẩu của riêng mình.",
    m02AccountsFirstLoginPageTitle: "Hoàn tất tài khoản",
    m02AccountsFirstLoginTitle: "Chào mừng bạn! Hoàn tất tài khoản",
    m02AccountsFirstLoginDescription:
      "Giáo viên đã tạo tài khoản cho bạn. Đặt mật khẩu của riêng bạn và kiểm tra thông tin trước khi vào lớp.",
    m02AccountsSectionPassword: "Mật khẩu mới",
    m02AccountsSectionProfile: "Thông tin của bạn",
    m02AccountsNewPassword: "Mật khẩu mới",
    m02AccountsPasswordHint:
      "12–24 ký tự, khác mật khẩu tạm, không chứa email hay tên của bạn.",
    m02AccountsFirstLoginSubmit: "Lưu và vào lớp",
    m02AccountsFirstLoginDone: "Đã lưu. Chào mừng bạn vào lớp!",
    m02AccountsSignedInAs: "Đang đăng nhập: {email}",
    err_PASSWORD_CHANGE_REQUIRED:
      "Bạn cần đặt mật khẩu mới trước khi tiếp tục.",
    err_PASSWORD_REUSED: "Mật khẩu mới phải khác mật khẩu tạm.",
    err_CREDENTIAL_NOT_REISSUABLE:
      "Không cấp lại được: học viên đã tự đổi mật khẩu hoặc không còn trong lớp. Hãy dùng “Quên mật khẩu” ở trang đăng nhập.",
  },
  en: {
    m02AccountsModeCreate: "Create accounts now",
    m02AccountsModeCreateHint:
      "The system creates a temporary password and adds students to the class right away.",
    m02AccountsModeInvite: "Send invitation only",
    m02AccountsModeInviteHint:
      "Students create their own account from the email link before joining.",
    m02AccountsCreateDescription:
      "Enter student emails. The system creates accounts with temporary passwords and adds them to the class right away; students must change the password at first sign-in.",
    m02AccountsSendEmail: "Email sign-in details to each student",
    m02AccountsSendEmailHint:
      "Each student only receives their own account. You can still view and export the list afterwards.",
    m02AccountsCreateSubmit: "Create accounts ({count})",
    m02AccountsCreated: "Accounts created and added to the class.",
    m02AccountsApproved: "Application approved and added to the class.",
    m02AccountsResultTitle: "Accounts are ready",
    m02AccountsResultDescription:
      "Send the sign-in details to your students. Temporary passwords work for 7 days or until the student changes it.",
    m02AccountsShareWarning:
      "Anyone with this list can sign in until each student changes their password. Share it only with the class.",
    m02AccountsColCode: "Student ID",
    m02AccountsColName: "Name",
    m02AccountsColEmail: "Sign-in email",
    m02AccountsColPassword: "Temporary password",
    m02AccountsColResult: "Result",
    m02AccountsColStatus: "Status",
    m02AccountsCopy: "Copy",
    m02AccountsCopyRow: "Copy details for {name}",
    m02AccountsCopied: "Copied.",
    m02AccountsCopyAll: "Copy all",
    m02AccountsCopyText:
      "{name}\nEmail: {email}\nTemporary password: {password}\nSign in: {url}",
    m02AccountsDownloadCsv: "Download list (CSV)",
    m02AccountsPrint: "Print cards / share",
    m02AccountsDone: "Done",
    m02AccountsShowPasswords: "Show passwords",
    m02AccountsHidePasswords: "Hide passwords",
    m02AccountsNoPassword: "—",
    m02AccountsExistingAccount: "Has an account, uses current password",
    m02AdmissionsOutcome_CREATED: "Account created and enrolled",
    m02AdmissionsOutcome_CREATED_PENDING:
      "Account created, not enrolled yet (invitation pending)",
    m02AdmissionsOutcome_ROLE_NOT_ELIGIBLE:
      "Email belongs to a teacher account",
    m02AccountsPanelTitle: "Student accounts issued",
    m02AccountsPanelHint:
      "Temporary passwords are shown until the student changes it or after 7 days.",
    m02AccountsState_ACTIVE: "Not changed yet",
    m02AccountsState_CHANGED: "Password changed",
    m02AccountsState_EXPIRED: "Temporary password expired",
    m02AccountsState_REVOKED: "Revoked",
    m02AccountsValidUntil: "Valid until {date}",
    m02AccountsReissue: "Reissue password",
    m02AccountsReissueTitle: "Reissue a password for {name}?",
    m02AccountsReissueDescription:
      "The old temporary password stops working and the student is signed out everywhere. The new one works for 7 days.",
    m02AccountsReissued: "New temporary password issued.",
    m02AccountsActions: "Actions",
    m02AccountsPrintPageTitle: "Account cards",
    m02AccountsPrintHeading: "Student account cards",
    m02AccountsPrintIntro:
      "One card per student. Print and cut along the lines, or take a screenshot and send it to each student privately.",
    m02AccountsPrintButton: "Print cards",
    m02AccountsPrintBack: "Back to class",
    m02AccountsPrintEmpty:
      "No temporary passwords are still valid. Students have changed their passwords or the passwords expired.",
    m02AccountsCardLogin: "Sign in at",
    m02AccountsCardNote: "At first sign-in you will set your own password.",
    m02AccountsFirstLoginPageTitle: "Finish your account",
    m02AccountsFirstLoginTitle: "Welcome! Finish your account",
    m02AccountsFirstLoginDescription:
      "Your teacher created this account for you. Set your own password and check your details before joining the class.",
    m02AccountsSectionPassword: "New password",
    m02AccountsSectionProfile: "Your details",
    m02AccountsNewPassword: "New password",
    m02AccountsPasswordHint:
      "12–24 characters, different from the temporary one, without your email or name.",
    m02AccountsFirstLoginSubmit: "Save and go to class",
    m02AccountsFirstLoginDone: "Saved. Welcome to your class!",
    m02AccountsSignedInAs: "Signed in as {email}",
    err_PASSWORD_CHANGE_REQUIRED: "Set a new password before continuing.",
    err_PASSWORD_REUSED:
      "The new password must differ from the temporary password.",
    err_CREDENTIAL_NOT_REISSUABLE:
      "Can't reissue: the student already changed their password or is no longer in the class. Use “Forgot password” on the sign-in page.",
  },
  "zh-CN": {
    m02AccountsModeCreate: "立即创建账号",
    m02AccountsModeCreateHint: "系统自动生成临时密码，并立即将学员加入班级。",
    m02AccountsModeInvite: "仅发送邀请",
    m02AccountsModeInviteHint: "学员通过邮件链接自行创建账号后再加入班级。",
    m02AccountsCreateDescription:
      "输入学员邮箱。系统会用临时密码创建账号并立即加入班级；学员首次登录时必须修改密码。",
    m02AccountsSendEmail: "通过邮件分别向每位学员发送登录信息",
    m02AccountsSendEmailHint:
      "每位学员只会收到自己的账号。创建后您仍可查看和导出名单。",
    m02AccountsCreateSubmit: "创建账号（{count}）",
    m02AccountsCreated: "账号已创建并加入班级。",
    m02AccountsApproved: "已通过报名并加入班级。",
    m02AccountsResultTitle: "账号已就绪",
    m02AccountsResultDescription:
      "请将登录信息发给学员。临时密码 7 天内有效，或在学员修改密码前有效。",
    m02AccountsShareWarning:
      "在学员修改密码前，拿到此名单的人都能登录。请只在班级群内分享。",
    m02AccountsColCode: "学员编号",
    m02AccountsColName: "姓名",
    m02AccountsColEmail: "登录邮箱",
    m02AccountsColPassword: "临时密码",
    m02AccountsColResult: "结果",
    m02AccountsColStatus: "状态",
    m02AccountsCopy: "复制",
    m02AccountsCopyRow: "复制 {name} 的登录信息",
    m02AccountsCopied: "已复制。",
    m02AccountsCopyAll: "全部复制",
    m02AccountsCopyText:
      "{name}\n邮箱：{email}\n临时密码：{password}\n登录：{url}",
    m02AccountsDownloadCsv: "下载名单（CSV）",
    m02AccountsPrint: "打印卡片 / 分享",
    m02AccountsDone: "完成",
    m02AccountsShowPasswords: "显示密码",
    m02AccountsHidePasswords: "隐藏密码",
    m02AccountsNoPassword: "—",
    m02AccountsExistingAccount: "已有账号，使用现有密码",
    m02AdmissionsOutcome_CREATED: "已创建账号并入班",
    m02AdmissionsOutcome_CREATED_PENDING: "已创建账号，尚未入班（邀请待处理）",
    m02AdmissionsOutcome_ROLE_NOT_ELIGIBLE: "该邮箱属于教师账号",
    m02AccountsPanelTitle: "已发放的学员账号",
    m02AccountsPanelHint: "临时密码仅在学员修改密码前或 7 天内显示。",
    m02AccountsState_ACTIVE: "尚未修改密码",
    m02AccountsState_CHANGED: "已修改密码",
    m02AccountsState_EXPIRED: "临时密码已过期",
    m02AccountsState_REVOKED: "已撤销",
    m02AccountsValidUntil: "有效期至 {date}",
    m02AccountsReissue: "重新发放密码",
    m02AccountsReissueTitle: "为 {name} 重新发放密码？",
    m02AccountsReissueDescription:
      "旧的临时密码将失效，学员会在所有设备上退出登录。新密码 7 天内有效。",
    m02AccountsReissued: "已发放新的临时密码。",
    m02AccountsActions: "操作",
    m02AccountsPrintPageTitle: "账号卡片",
    m02AccountsPrintHeading: "学员账号卡片",
    m02AccountsPrintIntro:
      "每张卡片对应一位学员。打印后沿线剪开，或截图分别私发给学员。",
    m02AccountsPrintButton: "打印卡片",
    m02AccountsPrintBack: "返回班级",
    m02AccountsPrintEmpty:
      "班级中已没有有效的临时密码。学员已修改密码或临时密码已过期。",
    m02AccountsCardLogin: "登录地址",
    m02AccountsCardNote: "首次登录时，您将设置自己的密码。",
    m02AccountsFirstLoginPageTitle: "完善账号",
    m02AccountsFirstLoginTitle: "欢迎！请完善您的账号",
    m02AccountsFirstLoginDescription:
      "老师已为您创建账号。请设置您自己的密码并核对信息，然后进入班级。",
    m02AccountsSectionPassword: "新密码",
    m02AccountsSectionProfile: "您的信息",
    m02AccountsNewPassword: "新密码",
    m02AccountsPasswordHint:
      "12–24 个字符，不同于临时密码，且不包含邮箱或姓名。",
    m02AccountsFirstLoginSubmit: "保存并进入班级",
    m02AccountsFirstLoginDone: "已保存，欢迎加入班级！",
    m02AccountsSignedInAs: "当前登录：{email}",
    err_PASSWORD_CHANGE_REQUIRED: "请先设置新密码再继续。",
    err_PASSWORD_REUSED: "新密码必须与临时密码不同。",
    err_CREDENTIAL_NOT_REISSUABLE:
      "无法重新发放：学员已自行修改密码或已不在班级中。请在登录页使用“忘记密码”。",
  },
} as const;
