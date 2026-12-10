/**
 * Thông báo mã lỗi M04 (`m04ErrorCodes` ở @qllh/domain). Thuộc phần nền —
 * sửa theo docs/02-tong-quan/m04-phan-cong.md. Khóa phải có đủ vi/en/zh-CN.
 * STALE_VERSION và IDEMPOTENCY_CONFLICT dùng thông báo chung của M01.
 */
export const m04Errors = {
  vi: {
    err_FILE_TYPE_BLOCKED:
      "Loại tệp này bị chặn vì lý do an toàn (ví dụ tệp chạy được, có macro hoặc định dạng Office cũ).",
    err_FILE_TYPE_NOT_ALLOWED: "Loại tệp này không được hỗ trợ ở đây.",
    err_FILE_TOO_LARGE: "Tệp vượt quá dung lượng cho phép của loại tệp này.",
    err_QUOTA_EXCEEDED:
      "Không gian lưu trữ đã đầy. Hãy xóa bớt tệp trong thùng rác hoặc liên hệ quản trị viên.",
    err_UPLOAD_NOT_FOUND: "Không tìm thấy lượt tải lên.",
    err_UPLOAD_EXPIRED: "Lượt tải lên đã hết hạn. Vui lòng tải lại tệp.",
    err_UPLOAD_MISMATCH:
      "Tệp nhận được không khớp với tệp đã chọn (kích thước hoặc nội dung). Vui lòng tải lại.",
    err_TYPE_MISMATCH:
      "Nội dung tệp không khớp với đuôi tệp. Hãy kiểm tra lại tệp gốc.",
    err_MACRO_NOT_ALLOWED:
      "Tệp có macro hoặc thành phần chạy được nên không được chấp nhận. Hãy lưu lại ở dạng không macro.",
    err_IMAGE_TOO_LARGE: "Ảnh có kích thước điểm ảnh quá lớn.",
    err_PROCESSING_FAILED:
      "Không xử lý được tệp. Hãy thử lại hoặc chọn tệp khác.",
    err_OBJECT_NOT_READY: "Tệp đang được kiểm tra, chưa dùng được.",
    err_EXTERNAL_URL_INVALID: "Liên kết không hợp lệ. Chỉ nhận liên kết https.",
    err_FILE_NOT_FOUND: "Không tìm thấy tệp.",
    err_FOLDER_NOT_FOUND: "Không tìm thấy thư mục.",
    err_DOCUMENT_NOT_FOUND: "Không tìm thấy tài liệu.",
    err_VERSION_NOT_FOUND: "Không tìm thấy phiên bản tài liệu.",
    err_FOLDER_CYCLE: "Không thể chuyển thư mục vào chính nó hoặc thư mục con.",
    err_FOLDER_DEPTH_EXCEEDED: "Thư mục lồng quá nhiều cấp.",
    err_FOLDER_NOT_EMPTY: "Thư mục vẫn còn nội dung.",
    err_ROOT_IMMUTABLE: "Không thể đổi tên, di chuyển hoặc xóa thư mục gốc.",
    err_NAME_CONFLICT: "Đã có mục cùng tên trong thư mục này.",
    err_LIBRARY_LIMIT_REACHED: "Kho tài liệu đã đạt giới hạn số lượng.",
    err_VERSION_IN_USE:
      "Phiên bản đang được chia sẻ hoặc gắn vào nhật ký nên chưa xóa được.",
    err_DOCUMENT_IN_USE:
      "Tài liệu đang được chia sẻ hoặc gắn vào nhật ký nên chưa xóa được.",
    err_SHARE_NOT_FOUND: "Không tìm thấy lượt chia sẻ.",
    err_SHARE_EXISTS: "Phiên bản này đã được chia sẻ cho lớp.",
    err_SHARE_NOT_ALLOWED: "Không thể chia sẻ cho lớp này lúc này.",
    err_PREVIEW_UNSUPPORTED: "Không xem trước được loại tệp này.",
    err_SHARES_CONFIRMATION_REQUIRED:
      "Thao tác này ảnh hưởng tới các chia sẻ đang có. Hãy xác nhận để tiếp tục.",
    err_JOURNAL_NOT_FOUND: "Không tìm thấy nhật ký buổi học.",
    err_JOURNAL_EXISTS: "Buổi học này đã có nhật ký.",
    err_JOURNAL_NOT_PUBLISHABLE: "Nhật ký chưa đủ điều kiện để đăng.",
    err_JOURNAL_TOO_EARLY: "Chưa thể đăng nhật ký cho buổi học này.",
    err_JOURNAL_CONTENT_INVALID: "Nội dung nhật ký không hợp lệ.",
    err_JOURNAL_LIMIT:
      "Nhật ký vượt giới hạn nội dung (độ dài, ảnh hoặc liên kết).",
    err_JOURNAL_DRAFT_STALE:
      "Bản nháp vừa được lưu ở nơi khác. Hãy tải lại để xem bản mới nhất.",
    err_JOURNAL_ALREADY_PUBLISHED: "Bản nhật ký đã đăng không sửa được.",
    err_TEMPLATE_NOT_FOUND: "Không tìm thấy mẫu nhật ký.",
    err_TEMPLATE_LIMIT_REACHED: "Đã đạt giới hạn số mẫu nhật ký.",
  },
  en: {
    err_FILE_TYPE_BLOCKED:
      "This file type is blocked for safety (for example executables, macros or legacy Office formats).",
    err_FILE_TYPE_NOT_ALLOWED: "This file type is not supported here.",
    err_FILE_TOO_LARGE: "The file exceeds the size limit for its type.",
    err_QUOTA_EXCEEDED:
      "Storage is full. Empty some files from the trash or contact an administrator.",
    err_UPLOAD_NOT_FOUND: "Upload not found.",
    err_UPLOAD_EXPIRED: "The upload has expired. Please upload the file again.",
    err_UPLOAD_MISMATCH:
      "The received file does not match the selected one (size or content). Please upload again.",
    err_TYPE_MISMATCH:
      "The file content does not match its extension. Please check the original file.",
    err_MACRO_NOT_ALLOWED:
      "The file contains macros or executable parts and cannot be accepted. Save it without macros.",
    err_IMAGE_TOO_LARGE: "The image dimensions are too large.",
    err_PROCESSING_FAILED:
      "The file could not be processed. Try again or choose another file.",
    err_OBJECT_NOT_READY:
      "The file is still being checked and cannot be used yet.",
    err_EXTERNAL_URL_INVALID: "Invalid link. Only https links are accepted.",
    err_FILE_NOT_FOUND: "File not found.",
    err_FOLDER_NOT_FOUND: "Folder not found.",
    err_DOCUMENT_NOT_FOUND: "Document not found.",
    err_VERSION_NOT_FOUND: "Document version not found.",
    err_FOLDER_CYCLE: "A folder cannot be moved into itself or its subfolder.",
    err_FOLDER_DEPTH_EXCEEDED: "Folders are nested too deeply.",
    err_FOLDER_NOT_EMPTY: "The folder is not empty.",
    err_ROOT_IMMUTABLE: "The root folder cannot be renamed, moved or deleted.",
    err_NAME_CONFLICT:
      "An item with the same name already exists in this folder.",
    err_LIBRARY_LIMIT_REACHED: "The library has reached its item limit.",
    err_VERSION_IN_USE:
      "This version is shared or attached to a journal and cannot be deleted yet.",
    err_DOCUMENT_IN_USE:
      "This document is shared or attached to a journal and cannot be deleted yet.",
    err_SHARE_NOT_FOUND: "Share not found.",
    err_SHARE_EXISTS: "This version is already shared with the class.",
    err_SHARE_NOT_ALLOWED: "Sharing with this class is not possible right now.",
    err_PREVIEW_UNSUPPORTED: "This file type cannot be previewed.",
    err_SHARES_CONFIRMATION_REQUIRED:
      "This action affects existing shares. Please confirm to continue.",
    err_JOURNAL_NOT_FOUND: "Lesson journal not found.",
    err_JOURNAL_EXISTS: "This lesson already has a journal.",
    err_JOURNAL_NOT_PUBLISHABLE: "The journal is not ready to publish.",
    err_JOURNAL_TOO_EARLY:
      "The journal for this lesson cannot be published yet.",
    err_JOURNAL_CONTENT_INVALID: "The journal content is invalid.",
    err_JOURNAL_LIMIT:
      "The journal exceeds content limits (length, images or links).",
    err_JOURNAL_DRAFT_STALE:
      "The draft was just saved elsewhere. Reload to see the latest version.",
    err_JOURNAL_ALREADY_PUBLISHED:
      "A published journal revision cannot be edited.",
    err_TEMPLATE_NOT_FOUND: "Journal template not found.",
    err_TEMPLATE_LIMIT_REACHED: "The journal template limit has been reached.",
  },
  "zh-CN": {
    err_FILE_TYPE_BLOCKED:
      "出于安全原因，此文件类型被禁止（例如可执行文件、含宏文件或旧版 Office 格式）。",
    err_FILE_TYPE_NOT_ALLOWED: "此处不支持该文件类型。",
    err_FILE_TOO_LARGE: "文件超过该类型允许的大小。",
    err_QUOTA_EXCEEDED: "存储空间已满。请清空回收站中的部分文件或联系管理员。",
    err_UPLOAD_NOT_FOUND: "未找到该上传。",
    err_UPLOAD_EXPIRED: "上传已过期，请重新上传文件。",
    err_UPLOAD_MISMATCH:
      "收到的文件与所选文件不一致（大小或内容），请重新上传。",
    err_TYPE_MISMATCH: "文件内容与扩展名不符，请检查原始文件。",
    err_MACRO_NOT_ALLOWED:
      "文件包含宏或可执行部分，无法接受。请另存为不含宏的格式。",
    err_IMAGE_TOO_LARGE: "图片像素尺寸过大。",
    err_PROCESSING_FAILED: "无法处理该文件。请重试或选择其他文件。",
    err_OBJECT_NOT_READY: "文件仍在检查中，暂时无法使用。",
    err_EXTERNAL_URL_INVALID: "链接无效，仅接受 https 链接。",
    err_FILE_NOT_FOUND: "未找到文件。",
    err_FOLDER_NOT_FOUND: "未找到文件夹。",
    err_DOCUMENT_NOT_FOUND: "未找到资料。",
    err_VERSION_NOT_FOUND: "未找到资料版本。",
    err_FOLDER_CYCLE: "不能将文件夹移动到其自身或子文件夹中。",
    err_FOLDER_DEPTH_EXCEEDED: "文件夹层级过深。",
    err_FOLDER_NOT_EMPTY: "文件夹不为空。",
    err_ROOT_IMMUTABLE: "根文件夹不能重命名、移动或删除。",
    err_NAME_CONFLICT: "此文件夹中已有同名项目。",
    err_LIBRARY_LIMIT_REACHED: "资料库已达到数量上限。",
    err_VERSION_IN_USE: "该版本正在共享或已附加到日志，暂时无法删除。",
    err_DOCUMENT_IN_USE: "该资料正在共享或已附加到日志，暂时无法删除。",
    err_SHARE_NOT_FOUND: "未找到该共享。",
    err_SHARE_EXISTS: "该版本已共享给此班级。",
    err_SHARE_NOT_ALLOWED: "目前无法共享给此班级。",
    err_PREVIEW_UNSUPPORTED: "无法预览此类文件。",
    err_SHARES_CONFIRMATION_REQUIRED: "此操作会影响现有共享，请确认后继续。",
    err_JOURNAL_NOT_FOUND: "未找到课堂日志。",
    err_JOURNAL_EXISTS: "该课次已有日志。",
    err_JOURNAL_NOT_PUBLISHABLE: "日志尚未满足发布条件。",
    err_JOURNAL_TOO_EARLY: "暂时无法发布该课次的日志。",
    err_JOURNAL_CONTENT_INVALID: "日志内容无效。",
    err_JOURNAL_LIMIT: "日志超出内容限制（长度、图片或链接）。",
    err_JOURNAL_DRAFT_STALE: "草稿刚在其他地方保存过，请刷新查看最新版本。",
    err_JOURNAL_ALREADY_PUBLISHED: "已发布的日志版本不能修改。",
    err_TEMPLATE_NOT_FOUND: "未找到日志模板。",
    err_TEMPLATE_LIMIT_REACHED: "日志模板数量已达上限。",
  },
} as const;
