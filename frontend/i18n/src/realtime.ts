/**
 * Chuỗi realtime và cài đặt âm thanh (ADR 0012): toast thông báo mới, menu
 * "Âm thanh và thông báo" ở thanh đầu cổng, tab Âm thanh trong trang tài khoản.
 * Khóa phải có đủ vi/en/zh-CN.
 */
export const realtimeMessages = {
  vi: {
    realtimeNewCount: "Bạn có {count} thông báo mới",
    realtimeOpen: "Mở",
    realtimeView: "Xem",
    accountTabSound: "Âm thanh",
    soundMenuLabel: "Âm thanh và thông báo",
    soundMenuTitle: "Âm thanh",
    soundSectionTitle: "Âm thanh và thông báo",
    soundDeviceNote:
      "Các cài đặt này chỉ áp dụng cho trình duyệt trên thiết bị đang dùng.",
    soundMoreSettings: "Cài đặt âm thanh đầy đủ",
    soundNotifications: "Pinky báo khi có thông báo mới",
    soundNotificationsHint:
      "Phát một tiếng Pinky ngắn khi có đơn, báo vắng, đổi lịch… mới trong lúc bạn đang mở trang.",
    soundMascot: "Giọng Pinky khi tương tác",
    soundMascotHint: "Pinky đáp lại khi bạn bấm vào Pinky, lưu hoặc đăng xuất.",
    soundToasts: "Tiếng báo của thông báo nhỏ",
    soundToastsHint:
      "Tiếng “ting” nhẹ khi hiện thông báo ở góc màn hình (đã lưu, có lỗi…).",
    soundPreviewTitle: "Nghe thử âm báo",
    soundPreviewHint:
      "Mỗi loại thông báo có một tiếng Pinky riêng để bạn nhận ra mà không cần nhìn.",
    soundTone_info: "Thông báo thường",
    soundTone_important: "Cần chú ý",
    soundTone_positive: "Tin vui",
    soundTone_negative: "Bị từ chối hoặc lỗi",
    soundDesktop: "Thông báo trên màn hình máy",
    soundDesktopHint:
      "Khi trang đang mở nhưng bạn ở tab hoặc ứng dụng khác, hệ điều hành sẽ hiện thông báo. Không gửi khi đã đóng trang.",
    soundDesktopOn: "Đang bật trên trình duyệt này.",
    soundDesktopOff:
      "Đang tắt. Bật để trình duyệt xin quyền hiển thị thông báo.",
    soundDesktopDenied:
      "Trình duyệt đang chặn thông báo của trang này. Mở biểu tượng ổ khóa cạnh địa chỉ trang để cho phép lại.",
    soundDesktopUnsupported:
      "Trình duyệt này không hỗ trợ thông báo trên màn hình máy.",
  },
  en: {
    realtimeNewCount:
      "{count, plural, one {You have # new notification} other {You have # new notifications}}",
    realtimeOpen: "Open",
    realtimeView: "View",
    accountTabSound: "Sound",
    soundMenuLabel: "Sound and notifications",
    soundMenuTitle: "Sound",
    soundSectionTitle: "Sound and notifications",
    soundDeviceNote: "These settings only apply to the browser on this device.",
    soundMoreSettings: "All sound settings",
    soundNotifications: "Pinky alerts me to new notifications",
    soundNotificationsHint:
      "Plays a short Pinky sound when a new application, absence request, schedule change… arrives while the page is open.",
    soundMascot: "Pinky's voice when I interact",
    soundMascotHint: "Pinky reacts when you tap Pinky, save or sign out.",
    soundToasts: "Sound for pop-up messages",
    soundToastsHint:
      "A soft chime when a message pops up in the corner (saved, error…).",
    soundPreviewTitle: "Preview alert sounds",
    soundPreviewHint:
      "Each kind of notification has its own Pinky sound, so you can tell them apart without looking.",
    soundTone_info: "Regular",
    soundTone_important: "Needs attention",
    soundTone_positive: "Good news",
    soundTone_negative: "Declined or failed",
    soundDesktop: "Desktop notifications",
    soundDesktopHint:
      "While the page is open but you are in another tab or app, your system shows a notification. Nothing is sent once the page is closed.",
    soundDesktopOn: "On for this browser.",
    soundDesktopOff:
      "Off. Turn it on and your browser will ask for permission to show notifications.",
    soundDesktopDenied:
      "Your browser is blocking notifications from this site. Use the lock icon next to the address to allow them again.",
    soundDesktopUnsupported:
      "This browser does not support desktop notifications.",
  },
  "zh-CN": {
    realtimeNewCount: "你有 {count} 条新通知",
    realtimeOpen: "打开",
    realtimeView: "查看",
    accountTabSound: "声音",
    soundMenuLabel: "声音与通知",
    soundMenuTitle: "声音",
    soundSectionTitle: "声音与通知",
    soundDeviceNote: "这些设置仅适用于当前设备上的浏览器。",
    soundMoreSettings: "全部声音设置",
    soundNotifications: "有新通知时由 Pinky 提醒",
    soundNotificationsHint:
      "页面打开时，收到新的报名、请假、课程变更等通知会播放一声简短的 Pinky 提示音。",
    soundMascot: "互动时的 Pinky 声音",
    soundMascotHint: "点击 Pinky、保存或退出登录时，Pinky 会回应。",
    soundToasts: "弹出消息提示音",
    soundToastsHint: "角落弹出消息（已保存、出错等）时的轻柔提示音。",
    soundPreviewTitle: "试听提示音",
    soundPreviewHint: "每类通知都有专属的 Pinky 声音，不看屏幕也能分辨。",
    soundTone_info: "普通通知",
    soundTone_important: "需要关注",
    soundTone_positive: "好消息",
    soundTone_negative: "被拒绝或出错",
    soundDesktop: "桌面通知",
    soundDesktopHint:
      "页面打开但你在其他标签页或应用时，系统会显示通知。关闭页面后不会再发送。",
    soundDesktopOn: "已在此浏览器开启。",
    soundDesktopOff: "已关闭。开启后浏览器会请求显示通知的权限。",
    soundDesktopDenied:
      "浏览器已阻止本网站的通知。请点击地址栏旁的锁形图标重新允许。",
    soundDesktopUnsupported: "此浏览器不支持桌面通知。",
  },
} as const;
