/**
 * Chuỗi của mascot Pinky (frontend/src/features/mascot). Lời thoại nằm ngoài SVG.
 * Khóa phải có đủ vi/en/zh-CN.
 */
export const mascotMessages = {
  vi: {
    mascot: {
      name: "Pinky, cú hồng đồng hành",
      welcome: "Chào mừng bạn trở lại!",
      dashboard: {
        teacher: "Pinky luôn ở đây hỗ trợ bạn dạy học.",
        student: "Cùng Pinky học thêm một chút hôm nay nhé!",
      },
      empty: {
        courses: "Chưa có khóa học nào.",
        classes: "Chưa có lớp học nào.",
        search: "Không tìm thấy kết quả phù hợp.",
      },
      loading: {
        default: "Đang tải…",
        schedule: "Đang sắp xếp lịch học…",
        material: "Đang tải tài liệu…",
        long: "Vẫn đang xử lý, bạn chờ thêm chút nhé.",
      },
      success: {
        attendance: "Đã lưu điểm danh.",
        assignment: "Đã giao bài tập.",
        submission: "Đã nộp bài thành công!",
        graduation: "Chúc mừng bạn đã hoàn thành khóa học!",
      },
      reminder: { class: "Sắp đến giờ học rồi!" },
      error: {
        network: "Không thể kết nối. Hãy thử lại.",
        generic: "Đã có lỗi xảy ra. Hãy thử lại.",
        notFound: "Không tìm thấy trang này.",
        notFoundDesc: "Trang có thể đã được di chuyển hoặc không còn tồn tại.",
      },
      preview: {
        badge: "Bản xem trước",
        title: "Pinky · bảng kiểm tra hoạt ảnh",
        desc: "Trang xem trước để QA trạng thái, hiệu ứng, kích thước và nhiều instance cùng lúc.",
        states: "Trạng thái",
        actions: "Hiệu ứng ngắn",
        sound: "Âm thanh theo ngữ cảnh",
        sizes: "Kích thước",
        adapters: "Loader và phản hồi",
        presets: "Thành phần dựng sẵn",
        replay: "Phát lại",
        motion: "Tắt chuyển động",
        startLoading: "Mô phỏng tác vụ 4 giây",
        pending: "P1 — chờ asset, đang hiển thị dạng cơ bản",
      },
      action: {
        retry: "Thử lại",
        cancel: "Hủy",
        close: "Đóng",
        home: "Về trang chính",
      },
      sound: {
        turnOn: "Bật âm thanh Pinky",
        turnOff: "Tắt âm thanh Pinky",
      },
    },
  },
  en: {
    mascot: {
      name: "Pinky, your pink owl companion",
      welcome: "Welcome back!",
      dashboard: {
        teacher: "Pinky is here to help you teach.",
        student: "Let's learn a little more with Pinky today!",
      },
      empty: {
        courses: "No courses yet.",
        classes: "No classes yet.",
        search: "No matching results.",
      },
      loading: {
        default: "Loading…",
        schedule: "Arranging your schedule…",
        material: "Loading materials…",
        long: "Still working on it, please wait a moment.",
      },
      success: {
        attendance: "Attendance saved.",
        assignment: "Assignment created.",
        submission: "Assignment submitted!",
        graduation: "Congratulations on completing the course!",
      },
      reminder: { class: "Class is starting soon!" },
      error: {
        network: "Unable to connect. Please try again.",
        generic: "Something went wrong. Please try again.",
        notFound: "Page not found.",
        notFoundDesc: "The page may have been moved or no longer exists.",
      },
      preview: {
        badge: "Preview",
        title: "Pinky · animation check board",
        desc: "Preview page to QA states, effects, sizes and many instances at once.",
        states: "States",
        actions: "Short effects",
        sound: "Contextual sounds",
        sizes: "Sizes",
        adapters: "Loader and feedback",
        presets: "Ready-made components",
        replay: "Replay",
        motion: "Turn off motion",
        startLoading: "Simulate a 4-second task",
        pending: "P1 — waiting for assets, showing the base pose",
      },
      action: {
        retry: "Try again",
        cancel: "Cancel",
        close: "Close",
        home: "Go to home",
      },
      sound: {
        turnOn: "Turn on Pinky sounds",
        turnOff: "Turn off Pinky sounds",
      },
    },
  },
  "zh-CN": {
    mascot: {
      name: "粉粉，陪伴你的粉色猫头鹰",
      welcome: "欢迎回来！",
      dashboard: {
        teacher: "粉粉随时协助你的教学。",
        student: "今天和粉粉一起多学一点吧！",
      },
      empty: {
        courses: "暂无课程。",
        classes: "暂无班级。",
        search: "没有找到匹配的结果。",
      },
      loading: {
        default: "加载中…",
        schedule: "正在安排课程…",
        material: "正在加载资料…",
        long: "仍在处理中，请稍候。",
      },
      success: {
        attendance: "考勤已保存。",
        assignment: "作业已布置。",
        submission: "作业提交成功！",
        graduation: "恭喜你完成课程！",
      },
      reminder: { class: "快上课啦！" },
      error: {
        network: "无法连接，请重试。",
        generic: "出现错误，请重试。",
        notFound: "页面未找到。",
        notFoundDesc: "该页面可能已移动或不存在。",
      },
      preview: {
        badge: "界面预览",
        title: "粉粉 · 动画检查面板",
        desc: "用于检查状态、动效、尺寸及多实例同时显示的预览页面。",
        states: "状态",
        actions: "短动效",
        sound: "情境音效",
        sizes: "尺寸",
        adapters: "加载与反馈",
        presets: "预设组件",
        replay: "重新播放",
        motion: "关闭动效",
        startLoading: "模拟4秒任务",
        pending: "P1 — 等待素材，暂以基础形态显示",
      },
      action: {
        retry: "重试",
        cancel: "取消",
        close: "关闭",
        home: "返回首页",
      },
      sound: {
        turnOn: "开启 Pinky 音效",
        turnOff: "关闭 Pinky 音效",
      },
    },
  },
} as const;
