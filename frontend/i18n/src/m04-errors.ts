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
      "Phiên bản đang được chia sẻ, gắn vào buổi học hoặc dùng trong bài tập nên chưa xóa được.",
    err_DOCUMENT_IN_USE:
      "Tài liệu đang được chia sẻ, gắn vào buổi học hoặc dùng trong bài tập nên chưa xóa được.",
    err_SHARE_NOT_FOUND: "Không tìm thấy lượt chia sẻ.",
    err_SHARE_EXISTS: "Phiên bản này đã được chia sẻ cho lớp.",
    err_SHARE_NOT_ALLOWED: "Không thể chia sẻ cho lớp này lúc này.",
    err_PREVIEW_UNSUPPORTED: "Không xem trước được loại tệp này.",
    err_SHARES_CONFIRMATION_REQUIRED:
      "Thao tác này ảnh hưởng tới các chia sẻ đang có. Hãy xác nhận để tiếp tục.",
    err_FEEDBACK_LESSON_NOT_OPEN:
      "Buổi học chưa diễn ra, đã hủy hoặc lớp không còn hoạt động nên chưa nhận xét được.",
    err_FEEDBACK_NOT_ELIGIBLE:
      "Học viên không có trong danh sách của buổi này.",
    err_FEEDBACK_STALE:
      "Nhận xét vừa được sửa ở nơi khác. Hãy tải lại để xem bản mới nhất.",
    err_FEEDBACK_PREVIEW_CHANGED:
      "Nhận xét hoặc danh sách học viên vừa đổi ở nơi khác. Xem lại rồi gửi.",
    err_FEEDBACK_EMPTY: "Chọn mức đánh giá trước khi gửi nhận xét.",
    err_FEEDBACK_INVALID: "Nội dung nhận xét không hợp lệ.",
    err_FEEDBACK_ATTENDANCE_REQUIRED:
      "Cần lưu điểm danh của buổi trước khi gửi nhận xét.",
    err_LESSON_PLAN_INVALID: "Nội dung giáo án không hợp lệ hoặc quá dài.",
    err_LESSON_PLAN_STALE:
      "Giáo án vừa được sửa ở nơi khác. Đã tải lại bản mới nhất.",
    err_LESSON_PLAN_LOCKED:
      "Buổi đã hủy hoặc lớp đã kết thúc nên chương trình chỉ xem được.",
    err_LESSON_PLAN_SOURCE_EMPTY: "Buổi được chọn chưa có giáo án để dùng.",
    err_PLAN_TEMPLATE_NOT_FOUND: "Không tìm thấy mẫu giáo án.",
    err_PLAN_TEMPLATE_LIMIT:
      "Đã đủ 30 mẫu giáo án. Hãy xóa bớt mẫu cũ trước khi lưu mẫu mới.",
    err_PLAN_TEMPLATE_STALE:
      "Mẫu vừa được sửa ở nơi khác. Hãy tải lại để xem bản mới nhất.",
    err_SYLLABUS_STALE:
      "Tổng quan lớp vừa được sửa ở nơi khác. Đã tải lại bản mới nhất.",
    err_PROGRAM_PUBLICATION_STALE:
      "Trạng thái công bố vừa thay đổi ở nơi khác. Hãy xem lại trước khi tiếp tục.",
    err_PROGRAM_LESSON_STALE:
      "Buổi học vừa được đổi lịch hoặc trạng thái. Hãy xem lại mốc mở nội dung.",
    err_PROGRAM_POLICY_STALE:
      "Cài đặt công bố vừa được sửa ở nơi khác. Đã tải lại bản mới nhất.",
    err_PROGRAM_EMPTY_PUBLIC_CONTENT:
      "Chưa có nội dung dành cho học viên để công bố.",
    err_PROGRAM_RELEASE_TIME_PASSED:
      "Thời điểm này đã qua. Hãy chọn giờ khác hoặc công bố ngay.",
    err_PROGRAM_NOT_PUBLISHABLE:
      "Buổi hoặc lớp này hiện không công bố nội dung được.",
    err_PROGRAM_PENDING_EXISTS:
      "Buổi này đã có lịch công bố. Hãy xác nhận thay lịch cũ.",
    err_PROGRAM_NO_PENDING: "Buổi này không còn lịch công bố nào đang chờ.",
    err_PROGRAM_NO_PUBLICATION: "Nội dung này chưa từng được công bố.",
    err_PROGRAM_PREVIEW_EXPIRED:
      "Bản xem trước đã quá 5 phút. Hãy xem lại rồi xác nhận.",
    err_PROGRAM_PREVIEW_MISMATCH:
      "Lựa chọn đã khác với bản xem trước. Hãy xem lại rồi xác nhận.",
    err_PROGRAM_BATCH_INVALID:
      "Lựa chọn không hợp lệ. Mỗi lần chọn từ 1 đến 50 buổi khác nhau.",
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
      "This version is shared, attached to a lesson or used in an assignment and cannot be deleted yet.",
    err_DOCUMENT_IN_USE:
      "This document is shared, attached to a lesson or used in an assignment and cannot be deleted yet.",
    err_SHARE_NOT_FOUND: "Share not found.",
    err_SHARE_EXISTS: "This version is already shared with the class.",
    err_SHARE_NOT_ALLOWED: "Sharing with this class is not possible right now.",
    err_PREVIEW_UNSUPPORTED: "This file type cannot be previewed.",
    err_SHARES_CONFIRMATION_REQUIRED:
      "This action affects existing shares. Please confirm to continue.",
    err_FEEDBACK_LESSON_NOT_OPEN:
      "The lesson has not started, was cancelled, or the class is no longer active, so feedback is not open.",
    err_FEEDBACK_NOT_ELIGIBLE: "This student is not on the lesson roster.",
    err_FEEDBACK_STALE:
      "This feedback was just changed elsewhere. Reload to see the latest version.",
    err_FEEDBACK_PREVIEW_CHANGED:
      "Feedback or the student list was just changed elsewhere. Review it, then send.",
    err_FEEDBACK_EMPTY: "Choose a rating before sending feedback.",
    err_FEEDBACK_INVALID: "The feedback content is invalid.",
    err_FEEDBACK_ATTENDANCE_REQUIRED:
      "Save the lesson attendance before sending feedback.",
    err_LESSON_PLAN_INVALID: "The lesson plan is invalid or too long.",
    err_LESSON_PLAN_STALE:
      "The lesson plan was just changed elsewhere. The latest version has been loaded.",
    err_LESSON_PLAN_LOCKED:
      "The lesson was cancelled or the class has ended, so the program is read-only.",
    err_LESSON_PLAN_SOURCE_EMPTY: "The selected lesson has no plan to use yet.",
    err_PLAN_TEMPLATE_NOT_FOUND: "Lesson plan template not found.",
    err_PLAN_TEMPLATE_LIMIT:
      "You already have 30 templates. Delete an old one before saving a new one.",
    err_PLAN_TEMPLATE_STALE:
      "The template was just changed elsewhere. Reload to see the latest version.",
    err_SYLLABUS_STALE:
      "The class overview was just changed elsewhere. The latest version has been loaded.",
    err_PROGRAM_PUBLICATION_STALE:
      "The publishing status was just changed elsewhere. Review it before continuing.",
    err_PROGRAM_LESSON_STALE:
      "The lesson time or status just changed. Check when the content will open.",
    err_PROGRAM_POLICY_STALE:
      "The publishing settings were just changed elsewhere. The latest version has been loaded.",
    err_PROGRAM_EMPTY_PUBLIC_CONTENT:
      "There is no student content to publish yet.",
    err_PROGRAM_RELEASE_TIME_PASSED:
      "This time has passed. Pick another time or publish now.",
    err_PROGRAM_NOT_PUBLISHABLE:
      "Content cannot be published for this lesson or class right now.",
    err_PROGRAM_PENDING_EXISTS:
      "This lesson already has a scheduled release. Confirm replacing it.",
    err_PROGRAM_NO_PENDING: "This lesson no longer has a scheduled release.",
    err_PROGRAM_NO_PUBLICATION: "This content has never been published.",
    err_PROGRAM_PREVIEW_EXPIRED:
      "The preview is more than 5 minutes old. Review it again, then confirm.",
    err_PROGRAM_PREVIEW_MISMATCH:
      "Your choice no longer matches the preview. Review it again, then confirm.",
    err_PROGRAM_BATCH_INVALID:
      "Invalid selection. Pick 1 to 50 different lessons at a time.",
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
    err_VERSION_IN_USE:
      "该版本正在共享、已附加到课次或用于作业，暂时无法删除。",
    err_DOCUMENT_IN_USE:
      "该资料正在共享、已附加到课次或用于作业，暂时无法删除。",
    err_SHARE_NOT_FOUND: "未找到该共享。",
    err_SHARE_EXISTS: "该版本已共享给此班级。",
    err_SHARE_NOT_ALLOWED: "目前无法共享给此班级。",
    err_PREVIEW_UNSUPPORTED: "无法预览此类文件。",
    err_SHARES_CONFIRMATION_REQUIRED: "此操作会影响现有共享，请确认后继续。",
    err_FEEDBACK_LESSON_NOT_OPEN:
      "课次尚未开始、已取消或班级已不再进行，暂不能点评。",
    err_FEEDBACK_NOT_ELIGIBLE: "该学员不在本课次名单中。",
    err_FEEDBACK_STALE: "该评语刚在别处被修改，请刷新查看最新版本。",
    err_FEEDBACK_PREVIEW_CHANGED:
      "评语或学员名单刚在别处更改，请查看后再发送。",
    err_FEEDBACK_EMPTY: "发送前请先选择评价等级。",
    err_FEEDBACK_INVALID: "评语内容无效。",
    err_FEEDBACK_ATTENDANCE_REQUIRED: "发送评语前需要先保存本课次考勤。",
    err_LESSON_PLAN_INVALID: "教案内容无效或过长。",
    err_LESSON_PLAN_STALE: "教案刚在别处被修改，已加载最新版本。",
    err_LESSON_PLAN_LOCKED: "课次已取消或班级已结束，课程计划只能查看。",
    err_LESSON_PLAN_SOURCE_EMPTY: "所选课次还没有可用的教案。",
    err_PLAN_TEMPLATE_NOT_FOUND: "找不到教案模板。",
    err_PLAN_TEMPLATE_LIMIT: "模板已达 30 个上限，请先删除旧模板再保存新模板。",
    err_PLAN_TEMPLATE_STALE: "模板刚在别处被修改，请重新加载查看最新版本。",
    err_SYLLABUS_STALE: "班级概览刚在别处被修改，已加载最新版本。",
    err_PROGRAM_PUBLICATION_STALE: "发布状态刚在别处发生变化，请先查看再继续。",
    err_PROGRAM_LESSON_STALE: "课次的时间或状态刚刚变更，请确认内容开放时间。",
    err_PROGRAM_POLICY_STALE: "发布设置刚在别处被修改，已加载最新版本。",
    err_PROGRAM_EMPTY_PUBLIC_CONTENT: "还没有可发布给学员的内容。",
    err_PROGRAM_RELEASE_TIME_PASSED: "该时间已过，请选择其他时间或立即发布。",
    err_PROGRAM_NOT_PUBLISHABLE: "该课次或班级目前无法发布内容。",
    err_PROGRAM_PENDING_EXISTS: "该课次已有发布计划，请确认替换原计划。",
    err_PROGRAM_NO_PENDING: "该课次已没有待执行的发布计划。",
    err_PROGRAM_NO_PUBLICATION: "该内容从未发布过。",
    err_PROGRAM_PREVIEW_EXPIRED: "预览已超过 5 分钟，请重新查看后确认。",
    err_PROGRAM_PREVIEW_MISMATCH: "所选内容与预览不一致，请重新查看后确认。",
    err_PROGRAM_BATCH_INVALID: "选择无效。每次可选择 1 至 50 个不同课次。",
  },
} as const;
