/**
 * Chuỗi dùng chung của cơ chế tự lưu (`frontend/src/lib/autosave`): xung đột
 * phiên bản, khôi phục bản nháp trên máy, lưu lỗi. Khóa phải có đủ vi/en/zh-CN.
 */
export const autosaveMessages = {
  vi: {
    autosaveConflictTitle: "Nội dung vừa được lưu ở nơi khác",
    autosaveConflictBody:
      "Bản bạn đang soạn vẫn ở đây, chưa ghi đè bản đã lưu. Chọn bản muốn giữ.",
    autosaveKeepMine: "Giữ bản của tôi",
    autosaveUseServer: "Dùng bản đã lưu",
    autosaveConflictToast:
      "Nội dung vừa được sửa ở nơi khác. Bản bạn đang soạn vẫn được giữ.",
    autosaveConflictStatus: "Chưa lưu — có bản mới hơn",
    autosaveRestored: "Đã khôi phục phần bạn soạn chưa kịp lưu.",
    autosaveRetry: "Thử lưu lại",
    autosaveKeptOnDevice: "Chưa lưu được — bản nháp vẫn giữ trên máy này.",
    autosaveNotKept:
      "Chưa lưu được và máy này không giữ được bản nháp. Đừng đóng trang trước khi lưu lại.",
  },
  en: {
    autosaveConflictTitle: "This was just saved elsewhere",
    autosaveConflictBody:
      "Your draft is still here and has not overwritten the saved version. Choose which one to keep.",
    autosaveKeepMine: "Keep my version",
    autosaveUseServer: "Use saved version",
    autosaveConflictToast:
      "This was just changed elsewhere. Your draft has been kept.",
    autosaveConflictStatus: "Not saved — newer version exists",
    autosaveRestored: "Restored the changes that had not been saved yet.",
    autosaveRetry: "Try saving again",
    autosaveKeptOnDevice: "Not saved yet — your draft is kept on this device.",
    autosaveNotKept:
      "Not saved, and this device could not keep a copy. Keep this page open until it saves.",
  },
  "zh-CN": {
    autosaveConflictTitle: "内容刚在别处被保存",
    autosaveConflictBody:
      "您正在编辑的草稿仍在此处，未覆盖已保存的版本。请选择要保留的版本。",
    autosaveKeepMine: "保留我的版本",
    autosaveUseServer: "使用已保存版本",
    autosaveConflictToast: "内容刚在别处被修改，您正在编辑的草稿已保留。",
    autosaveConflictStatus: "未保存 — 有更新的版本",
    autosaveRestored: "已恢复尚未保存的内容。",
    autosaveRetry: "重新保存",
    autosaveKeptOnDevice: "尚未保存 — 草稿已保留在此设备上。",
    autosaveNotKept: "尚未保存，此设备也无法保留草稿。保存成功前请勿关闭页面。",
  },
} as const;
