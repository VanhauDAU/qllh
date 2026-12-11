/**
 * Chuỗi M04 dùng chung (trình soạn nội dung, tải lên, xem trước tệp, dung
 * lượng, tab chờ). Thuộc phần nền — sửa theo docs/02-tong-quan/m04-phan-cong.md.
 * Khóa phải có đủ vi/en/zh-CN.
 */
export const m04Shared = {
  vi: {
    // Trình soạn nội dung
    m04EditorLabel: "Nội dung bài học",
    m04EditorToolbar: "Định dạng văn bản",
    m04EditorPlaceholder: "Viết nội dung bài học…",
    m04EditorBlockType: "Kiểu đoạn",
    m04EditorParagraph: "Đoạn văn",
    m04EditorHeading2: "Tiêu đề lớn",
    m04EditorHeading3: "Tiêu đề vừa",
    m04EditorHeading4: "Tiêu đề nhỏ",
    m04EditorBold: "In đậm",
    m04EditorItalic: "In nghiêng",
    m04EditorUnderline: "Gạch chân",
    m04EditorStrike: "Gạch ngang",
    m04EditorTextColor: "Màu chữ",
    m04EditorHighlight: "Tô nền chữ",
    m04EditorColorDefault: "Màu mặc định",
    m04EditorHighlightNone: "Không tô nền",
    m04EditorFontSize: "Cỡ chữ",
    m04EditorFontSizeSmall: "Nhỏ",
    m04EditorFontSizeNormal: "Vừa (mặc định)",
    m04EditorFontSizeLarge: "Lớn",
    m04EditorFontSizeXLarge: "Rất lớn",
    m04EditorBulletList: "Danh sách chấm",
    m04EditorOrderedList: "Danh sách số",
    m04EditorTable: "Bảng",
    m04EditorTableInsert: "Chèn bảng 3 × 3",
    m04EditorTableAddRow: "Thêm dòng bên dưới",
    m04EditorTableAddColumn: "Thêm cột bên phải",
    m04EditorTableDeleteRow: "Xóa dòng này",
    m04EditorTableDeleteColumn: "Xóa cột này",
    m04EditorTableDelete: "Xóa cả bảng",
    m04EditorBlockquote: "Trích dẫn",
    m04EditorHorizontalRule: "Đường phân cách",
    m04EditorLink: "Liên kết",
    m04EditorLinkTitle: "Gắn liên kết",
    m04EditorLinkDescription:
      "Chỉ nhận địa chỉ bắt đầu bằng https:// hoặc mailto:. Học viên mở liên kết trong thẻ mới.",
    m04EditorLinkUrl: "Địa chỉ liên kết",
    m04EditorLinkInvalid:
      "Địa chỉ chưa đúng. Hãy dùng dạng https://… hoặc mailto:ten@vidu.com.",
    m04EditorLinkApply: "Gắn liên kết",
    m04EditorLinkRemove: "Bỏ liên kết",
    m04EditorImage: "Chèn ảnh",
    m04EditorImageUploading: "Đang tải ảnh lên…",
    m04EditorImageUploadFailed: "Tải ảnh lỗi — Thử lại hoặc Bỏ",
    m04EditorImageRetry: "Thử lại",
    m04EditorImageRemove: "Bỏ",
    m04EditorImageUnavailable: "Ảnh chưa hiển thị được",
    m04EditorUndo: "Hoàn tác",
    m04EditorRedo: "Làm lại",
    m04EditorExternalImage:
      "Ảnh dán từ trang ngoài chưa được thêm. Hãy lưu ảnh về máy rồi tải lên để giữ lại.",
    m04EditorRemovedFormatting:
      "Đã bỏ một số định dạng không hỗ trợ trong phần vừa dán.",
    m04ColorGray: "Xám",
    m04ColorRed: "Đỏ",
    m04ColorOrange: "Cam",
    m04ColorYellow: "Vàng",
    m04ColorGreen: "Xanh lá",
    m04ColorTeal: "Xanh ngọc",
    m04ColorBlue: "Xanh dương",
    m04ColorPurple: "Tím",
    m04ColorPink: "Hồng",

    // Tải lên
    m04UploadPick: "Chọn tệp",
    m04UploadDropTitle: "Kéo thả tệp vào đây",
    m04UploadDropHint: "hoặc bấm Chọn tệp. Tối đa {max} tệp mỗi lần.",
    m04UploadDropActive: "Thả tệp để tải lên",
    m04UploadAccepted: "Định dạng nhận: {formats}",
    m04UploadBatchLimit:
      "Mỗi lần chỉ thêm được {max} tệp. {count} tệp còn lại chưa được thêm, hãy chọn lại sau.",
    m04UploadLeaveWarning:
      "Còn tệp đang tải lên. Nếu rời trang, các tệp này sẽ dừng tải.",
    m04UploadStatusWaiting: "Đang chờ",
    m04UploadStatusUploading: "Đang tải lên",
    m04UploadStatusUploadingPercent: "Đang tải lên {percent}",
    m04UploadStatusChecking: "Đang kiểm tra",
    m04UploadStatusStillChecking:
      "Vẫn đang kiểm tra, tệp sẽ tự xuất hiện khi xong",
    m04UploadStatusReady: "Sẵn sàng",
    m04UploadStatusRejected: "Bị từ chối: {reason}",
    m04UploadStatusFailed: "Chưa tải lên được: {reason}",
    m04UploadStatusServerRetrying:
      "Hệ thống chưa xử lý xong tệp và sẽ tự thử lại",
    m04UploadStatusCancelled: "Đã hủy",
    m04UploadReason_FILE_TYPE_BLOCKED:
      "Loại tệp này không được nhận vì lý do an toàn (tệp chạy được, tệp nén, tệp Office đời cũ hoặc có macro).",
    m04UploadReason_FILE_TYPE_NOT_ALLOWED: "Định dạng này chưa được hỗ trợ.",
    m04UploadReason_FILE_TOO_LARGE: "Tệp quá lớn, tối đa {max} cho loại này.",
    m04UploadReason_FILE_TOO_LARGE_GENERIC:
      "Tệp vượt dung lượng cho phép của loại này.",
    m04UploadReason_FILE_EMPTY: "Tệp trống, không có nội dung.",
    m04UploadReason_QUOTA_EXCEEDED:
      "Không gian lưu trữ đã đầy. Hãy xóa bớt tệp không cần nữa.",
    m04UploadReason_UPLOAD_EXPIRED:
      "Phiên tải lên đã hết hạn. Bấm Thử lại để tải lại.",
    m04UploadReason_UPLOAD_MISMATCH:
      "Tệp nhận được không trọn vẹn. Bấm Thử lại để tải lại.",
    m04UploadReason_TYPE_MISMATCH:
      "Nội dung tệp không khớp với đuôi tệp (ví dụ một tệp khác bị đổi tên thành .pdf).",
    m04UploadReason_MACRO_NOT_ALLOWED:
      "Tệp có macro nên không được nhận. Hãy lưu lại dạng không macro (.docx, .xlsx, .pptx).",
    m04UploadReason_IMAGE_TOO_LARGE:
      "Ảnh có độ phân giải quá lớn. Hãy thu nhỏ ảnh rồi tải lại.",
    m04UploadReason_PROCESSING_FAILED:
      "Hệ thống không xử lý được tệp này. Hãy thử tải lại sau.",
    m04UploadReason_NETWORK_ERROR:
      "Mất kết nối mạng. Kiểm tra mạng rồi bấm Thử lại.",
    m04UploadReason_UPLOAD_FAILED:
      "Không gửi được tệp lên kho lưu trữ. Bấm Thử lại.",
    m04UploadReason_UNAVAILABLE:
      "Chức năng tải lên tạm thời chưa sẵn sàng. Hãy thử lại sau.",
    m04UploadReason_UNKNOWN: "Đã có lỗi xảy ra. Bấm Thử lại.",

    // Khay tải lên
    m04TrayTitle: "Tải lên",
    m04TraySummaryActive: "Đang tải {done}/{total} tệp",
    m04TraySummaryDone: "Đã xong {total} tệp",
    m04TraySummaryIssues: "{count} tệp cần xem lại",
    m04TrayCollapse: "Thu gọn khay tải lên",
    m04TrayExpand: "Mở rộng khay tải lên",
    m04TrayClose: "Đóng khay tải lên",
    m04TrayCancel: "Hủy",
    m04TrayCancelFile: "Hủy tải {name}",
    m04TrayRetry: "Thử lại",
    m04TrayRetryFile: "Thử tải lại {name}",
    m04TrayRemoveFile: "Bỏ {name} khỏi danh sách",

    // Xem trước tệp
    m04PreviewDownload: "Tải xuống",
    m04PreviewDownloadToOpen: "Tải xuống để mở",
    m04PreviewOpenNewTab: "Mở trong thẻ mới",
    m04PreviewNotSupported:
      "Định dạng {format} không xem trực tiếp được trên trình duyệt.",
    m04PreviewOpenWithApp:
      "Hãy tải xuống rồi mở bằng phần mềm phù hợp đã cập nhật bản mới (ví dụ Microsoft Office, WPS Office hoặc LibreOffice).",
    m04PreviewNoDownload: "Tệp này chưa được phép tải xuống.",
    m04PreviewLoading: "Đang mở tệp…",
    m04PreviewOfficeNote:
      "Bản xem nhanh trên trình duyệt: phông chữ và bố cục có thể khác bản gốc. Tải xuống để xem chính xác.",
    m04PreviewTooLarge:
      "Tệp quá lớn để xem nhanh trên trình duyệt. Hãy tải xuống để mở.",
    m04PreviewRowsTruncated:
      "Chỉ hiện {shown} trên {total} dòng. Tải xuống để xem đầy đủ.",
    m04PreviewDocTruncated:
      "Tài liệu dài, chỉ hiện phần đầu. Tải xuống để xem đầy đủ.",
    m04PreviewEmptyFile: "Tệp không có nội dung để hiển thị.",
    m04PreviewSlide: "Trang {index}/{total}",
    m04PreviewSheets: "Trang tính",
    m04PreviewMissingTitle: "Không tìm thấy nội dung tệp trên máy chủ",
    m04PreviewMissingHint:
      "Tệp có thể đã bị xóa hoặc chưa lưu trọn. Người quản lý tài liệu cần tải tệp lên lại.",
    m04PreviewDeniedTitle: "Bạn chưa có quyền xem tệp này",
    m04PreviewDeniedHint:
      "Phiên đăng nhập có thể đã hết hạn hoặc tệp đã ngừng chia sẻ. Tải lại trang rồi thử lại.",
    m04PreviewUnreadableTitle: "Không đọc được nội dung tệp",
    m04PreviewUnreadableHint:
      "Tệp có thể bị hỏng hoặc dùng định dạng cũ. Hãy tải xuống để mở bằng phần mềm phù hợp.",
    m04PreviewNetworkTitle: "Chưa mở được tệp",
    m04PreviewNetworkHint: "Kiểm tra kết nối mạng rồi thử lại.",
    m04PreviewServerTitle: "Máy chủ chưa trả được tệp",
    m04PreviewServerHint: "Đây thường là lỗi tạm thời. Thử lại sau ít phút.",
    m04PreviewRetry: "Thử lại",
    m04PreviewTextTruncated:
      "Tệp dài nên chỉ hiện phần đầu. Tải xuống để xem đầy đủ.",
    m04PreviewPdfHint:
      "Không thấy nội dung PDF? Một số điện thoại không hiện PDF trong trang, hãy mở trong thẻ mới.",
    m04PreviewEmbedInvalid: "Liên kết này không nhúng xem trước được.",
    m04FormatGroup_PDF: "PDF",
    m04FormatGroup_WORD: "Word",
    m04FormatGroup_EXCEL: "Excel",
    m04FormatGroup_POWERPOINT: "PowerPoint",
    m04FormatGroup_TEXT: "Văn bản TXT",
    m04FormatGroup_CSV: "Bảng CSV",
    m04FormatGroup_IMAGE: "Ảnh",
    m04FormatGroup_GIF: "Ảnh GIF",
    m04FormatGroup_AUDIO: "Âm thanh",
    m04FormatGroup_VIDEO: "Video",

    // Dung lượng
    m04QuotaTitle: "Dung lượng lưu trữ",
    m04QuotaSummary: "Đã dùng {used} trên {total}",
    m04QuotaUsed: "Đã dùng",
    m04QuotaReserved: "Đang giữ cho tệp đang tải",
    m04QuotaRemaining: "Còn trống",
    m04QuotaBanner80:
      "Đã dùng {percent} dung lượng. Hãy dọn bớt tệp không cần nữa.",
    m04QuotaBanner90:
      "Sắp hết dung lượng (đã dùng {percent}). Khi đầy, bạn sẽ không tải thêm tệp được.",
    m04QuotaBanner100:
      "Đã hết dung lượng. Bạn không tải thêm tệp được, nhưng vẫn xem, tải xuống và xóa tệp như bình thường.",
    m04QuotaShowLargest: "Xem tệp lớn nhất",

    // Tab chờ tính năng
    m04ComingTitle: "Sắp có",
    m04ComingClassDocuments:
      "Tài liệu chia sẻ cho lớp sẽ hiện ở đây: thêm từ kho tài liệu hoặc tải lên rồi chia sẻ ngay cho học viên.",
    m04ComingClassJournal:
      "Nhật ký từng buổi học sẽ hiện ở đây: viết nội dung bài, từ vựng, ngữ pháp và đăng cho học viên.",
    m04ComingStudentDocuments:
      "Tài liệu giáo viên chia sẻ cho lớp sẽ hiện ở đây để bạn xem và tải về.",
    m04ComingStudentJournal:
      "Nhật ký các buổi học (nội dung bài, từ vựng, ngữ pháp) sẽ hiện ở đây.",
    m04PickerTitle: "Chọn từ kho tài liệu",
    m04ComingPicker:
      "Kho tài liệu đang được hoàn thiện. Khi xong, bạn sẽ chọn tệp đã tải lên tại đây.",
    // Thông báo M04 (worker, thiết kế 12.6): `m04Notify_{kind}`.
    m04Notify_document_shared: "Lớp {className} có {count} tài liệu mới.",
    m04Notify_journal_published:
      "Nhật ký buổi {code} lớp {className} đã được đăng.",
    m04Notify_journal_republished:
      "Nhật ký buổi {code} lớp {className} vừa được cập nhật.",
    m04Notify_journal_unpublished:
      "Giáo viên đã gỡ nhật ký buổi {code} lớp {className}.",
    m04Notify_journal_hidden_lesson_cancelled:
      "Buổi {code} lớp {className} bị hủy nên nhật ký của buổi được ẩn.",
    m04Notify_journal_schedule_failed:
      "Chưa đăng được nhật ký buổi {code} lớp {className} theo giờ hẹn. Mở để xem lý do và đăng lại.",
    m04Notify_object_rejected:
      "Một tệp bạn tải lên không dùng được. Mở để xem lý do và tải lại.",
    m04Notify_object_failed:
      "Một tệp bạn tải lên bị lỗi khi xử lý. Mở để tải lại.",
    m04Notify_quota_80: "Kho tài liệu đã dùng {count}% dung lượng.",
    m04Notify_quota_90: "Kho tài liệu đã dùng {count}% dung lượng — sắp đầy.",
    m04Notify_quota_100:
      "Kho tài liệu đã đầy. Bạn chưa tải lên được tệp mới cho tới khi dọn bớt tệp.",
  },
  en: {
    m04EditorLabel: "Lesson content",
    m04EditorToolbar: "Text formatting",
    m04EditorPlaceholder: "Write the lesson content…",
    m04EditorBlockType: "Text style",
    m04EditorParagraph: "Paragraph",
    m04EditorHeading2: "Large heading",
    m04EditorHeading3: "Medium heading",
    m04EditorHeading4: "Small heading",
    m04EditorBold: "Bold",
    m04EditorItalic: "Italic",
    m04EditorUnderline: "Underline",
    m04EditorStrike: "Strikethrough",
    m04EditorTextColor: "Text color",
    m04EditorHighlight: "Highlight",
    m04EditorColorDefault: "Default color",
    m04EditorHighlightNone: "No highlight",
    m04EditorFontSize: "Font size",
    m04EditorFontSizeSmall: "Small",
    m04EditorFontSizeNormal: "Normal (default)",
    m04EditorFontSizeLarge: "Large",
    m04EditorFontSizeXLarge: "Extra large",
    m04EditorBulletList: "Bulleted list",
    m04EditorOrderedList: "Numbered list",
    m04EditorTable: "Table",
    m04EditorTableInsert: "Insert 3 × 3 table",
    m04EditorTableAddRow: "Add row below",
    m04EditorTableAddColumn: "Add column to the right",
    m04EditorTableDeleteRow: "Delete this row",
    m04EditorTableDeleteColumn: "Delete this column",
    m04EditorTableDelete: "Delete table",
    m04EditorBlockquote: "Quote",
    m04EditorHorizontalRule: "Divider",
    m04EditorLink: "Link",
    m04EditorLinkTitle: "Add a link",
    m04EditorLinkDescription:
      "Only addresses starting with https:// or mailto: are accepted. Students open links in a new tab.",
    m04EditorLinkUrl: "Link address",
    m04EditorLinkInvalid:
      "This address isn't valid. Use https://… or mailto:name@example.com.",
    m04EditorLinkApply: "Add link",
    m04EditorLinkRemove: "Remove link",
    m04EditorImage: "Insert image",
    m04EditorImageUploading: "Uploading image…",
    m04EditorImageUploadFailed: "Image upload failed — Retry or Remove",
    m04EditorImageRetry: "Retry",
    m04EditorImageRemove: "Remove",
    m04EditorImageUnavailable: "Image not available yet",
    m04EditorUndo: "Undo",
    m04EditorRedo: "Redo",
    m04EditorExternalImage:
      "Images pasted from other websites were not added. Save the image to your device and upload it to keep it.",
    m04EditorRemovedFormatting:
      "Some unsupported formatting was removed from what you pasted.",
    m04ColorGray: "Gray",
    m04ColorRed: "Red",
    m04ColorOrange: "Orange",
    m04ColorYellow: "Yellow",
    m04ColorGreen: "Green",
    m04ColorTeal: "Teal",
    m04ColorBlue: "Blue",
    m04ColorPurple: "Purple",
    m04ColorPink: "Pink",

    m04UploadPick: "Choose files",
    m04UploadDropTitle: "Drag and drop files here",
    m04UploadDropHint: "or click Choose files. Up to {max} files at a time.",
    m04UploadDropActive: "Drop files to upload",
    m04UploadAccepted: "Accepted formats: {formats}",
    m04UploadBatchLimit:
      "You can add up to {max} files at a time. {count} remaining files were not added; please choose them again later.",
    m04UploadLeaveWarning:
      "Files are still uploading. If you leave this page, those uploads will stop.",
    m04UploadStatusWaiting: "Waiting",
    m04UploadStatusUploading: "Uploading",
    m04UploadStatusUploadingPercent: "Uploading {percent}",
    m04UploadStatusChecking: "Checking",
    m04UploadStatusStillChecking:
      "Still checking; the file will appear when it's done",
    m04UploadStatusReady: "Ready",
    m04UploadStatusRejected: "Rejected: {reason}",
    m04UploadStatusFailed: "Upload failed: {reason}",
    m04UploadStatusServerRetrying:
      "The file isn't processed yet; the system will try again automatically",
    m04UploadStatusCancelled: "Cancelled",
    m04UploadReason_FILE_TYPE_BLOCKED:
      "This file type isn't accepted for safety reasons (programs, archives, old or macro-enabled Office files).",
    m04UploadReason_FILE_TYPE_NOT_ALLOWED: "This format isn't supported yet.",
    m04UploadReason_FILE_TOO_LARGE:
      "The file is too large; the limit for this type is {max}.",
    m04UploadReason_FILE_TOO_LARGE_GENERIC:
      "The file is larger than allowed for this type.",
    m04UploadReason_FILE_EMPTY: "The file is empty.",
    m04UploadReason_QUOTA_EXCEEDED:
      "Your storage is full. Delete files you no longer need.",
    m04UploadReason_UPLOAD_EXPIRED:
      "The upload session expired. Click Retry to upload again.",
    m04UploadReason_UPLOAD_MISMATCH:
      "The file arrived incomplete. Click Retry to upload again.",
    m04UploadReason_TYPE_MISMATCH:
      "The file content doesn't match its extension (for example, another file renamed to .pdf).",
    m04UploadReason_MACRO_NOT_ALLOWED:
      "The file contains macros and can't be accepted. Save it without macros (.docx, .xlsx, .pptx).",
    m04UploadReason_IMAGE_TOO_LARGE:
      "The image resolution is too high. Resize it and upload again.",
    m04UploadReason_PROCESSING_FAILED:
      "The system couldn't process this file. Please try again later.",
    m04UploadReason_NETWORK_ERROR:
      "Connection lost. Check your network and click Retry.",
    m04UploadReason_UPLOAD_FAILED:
      "The file couldn't be sent to storage. Click Retry.",
    m04UploadReason_UNAVAILABLE:
      "Uploading isn't available right now. Please try again later.",
    m04UploadReason_UNKNOWN: "Something went wrong. Click Retry.",

    m04TrayTitle: "Uploads",
    m04TraySummaryActive: "Uploading {done} of {total} files",
    m04TraySummaryDone: "{total} files done",
    m04TraySummaryIssues: "{count} files need attention",
    m04TrayCollapse: "Collapse uploads",
    m04TrayExpand: "Expand uploads",
    m04TrayClose: "Close uploads",
    m04TrayCancel: "Cancel",
    m04TrayCancelFile: "Cancel uploading {name}",
    m04TrayRetry: "Retry",
    m04TrayRetryFile: "Retry uploading {name}",
    m04TrayRemoveFile: "Remove {name} from the list",

    m04PreviewDownload: "Download",
    m04PreviewDownloadToOpen: "Download to open",
    m04PreviewOpenNewTab: "Open in new tab",
    m04PreviewNotSupported: "{format} files can't be previewed in the browser.",
    m04PreviewOpenWithApp:
      "Download it and open it with suitable, up-to-date software (for example Microsoft Office, WPS Office or LibreOffice).",
    m04PreviewNoDownload: "Downloading this file isn't allowed.",
    m04PreviewLoading: "Opening file…",
    m04PreviewOfficeNote:
      "Quick browser preview: fonts and layout may differ from the original. Download for the exact version.",
    m04PreviewTooLarge:
      "This file is too large to preview in the browser. Download it to open.",
    m04PreviewRowsTruncated:
      "Showing {shown} of {total} rows. Download to see everything.",
    m04PreviewDocTruncated:
      "Long document, only the beginning is shown. Download to see everything.",
    m04PreviewEmptyFile: "This file has no content to show.",
    m04PreviewSlide: "Slide {index}/{total}",
    m04PreviewSheets: "Sheets",
    m04PreviewMissingTitle: "The file's content wasn't found on the server",
    m04PreviewMissingHint:
      "It may have been deleted or not saved completely. The document's owner needs to upload it again.",
    m04PreviewDeniedTitle: "You don't have access to this file",
    m04PreviewDeniedHint:
      "Your session may have expired or the file is no longer shared. Reload the page and try again.",
    m04PreviewUnreadableTitle: "The file's content couldn't be read",
    m04PreviewUnreadableHint:
      "The file may be damaged or use an old format. Download it and open it with a suitable app.",
    m04PreviewNetworkTitle: "The file couldn't be opened",
    m04PreviewNetworkHint: "Check your network connection and try again.",
    m04PreviewServerTitle: "The server couldn't return the file",
    m04PreviewServerHint:
      "This is usually temporary. Try again in a few minutes.",
    m04PreviewRetry: "Try again",
    m04PreviewTextTruncated:
      "This file is long, so only the beginning is shown. Download it to see everything.",
    m04PreviewPdfHint:
      "Don't see the PDF? Some phones can't show PDFs inside a page; open it in a new tab.",
    m04PreviewEmbedInvalid: "This link can't be previewed here.",
    m04FormatGroup_PDF: "PDF",
    m04FormatGroup_WORD: "Word",
    m04FormatGroup_EXCEL: "Excel",
    m04FormatGroup_POWERPOINT: "PowerPoint",
    m04FormatGroup_TEXT: "Text (TXT)",
    m04FormatGroup_CSV: "CSV spreadsheet",
    m04FormatGroup_IMAGE: "Image",
    m04FormatGroup_GIF: "GIF image",
    m04FormatGroup_AUDIO: "Audio",
    m04FormatGroup_VIDEO: "Video",

    m04QuotaTitle: "Storage",
    m04QuotaSummary: "{used} of {total} used",
    m04QuotaUsed: "Used",
    m04QuotaReserved: "Reserved for uploads in progress",
    m04QuotaRemaining: "Available",
    m04QuotaBanner80:
      "You've used {percent} of your storage. Consider removing files you no longer need.",
    m04QuotaBanner90:
      "Storage is almost full ({percent} used). When it's full you won't be able to upload more files.",
    m04QuotaBanner100:
      "Storage is full. You can't upload more files, but you can still view, download and delete files as usual.",
    m04QuotaShowLargest: "View largest files",

    m04ComingTitle: "Coming soon",
    m04ComingClassDocuments:
      "Materials shared with this class will appear here: add them from your library or upload and share them with students right away.",
    m04ComingClassJournal:
      "Lesson journals will appear here: write the lesson content, vocabulary and grammar, then publish them to students.",
    m04ComingStudentDocuments:
      "Materials your teacher shares with the class will appear here for you to view and download.",
    m04ComingStudentJournal:
      "Lesson journals (content, vocabulary, grammar) will appear here.",
    m04PickerTitle: "Choose from your library",
    m04ComingPicker:
      "The document library is being finished. Soon you'll be able to pick uploaded files here.",
    // Thông báo M04 (worker, thiết kế 12.6): `m04Notify_{kind}`.
    m04Notify_document_shared:
      "{className} has {count, plural, one {# new document} other {# new documents}}.",
    m04Notify_journal_published:
      "The journal for lesson {code} of {className} has been posted.",
    m04Notify_journal_republished:
      "The journal for lesson {code} of {className} was updated.",
    m04Notify_journal_unpublished:
      "Your teacher removed the journal for lesson {code} of {className}.",
    m04Notify_journal_hidden_lesson_cancelled:
      "Lesson {code} of {className} was cancelled, so its journal is hidden.",
    m04Notify_journal_schedule_failed:
      "The journal for lesson {code} of {className} could not be posted at the scheduled time. Open it to see why and post again.",
    m04Notify_object_rejected:
      "A file you uploaded can’t be used. Open to see why and upload again.",
    m04Notify_object_failed:
      "A file you uploaded failed to process. Open to upload it again.",
    m04Notify_quota_80: "Your library has used {count}% of its storage.",
    m04Notify_quota_90:
      "Your library has used {count}% of its storage — almost full.",
    m04Notify_quota_100:
      "Your library is full. You can’t upload new files until you free up space.",
  },
  "zh-CN": {
    m04EditorLabel: "课程内容",
    m04EditorToolbar: "文本格式",
    m04EditorPlaceholder: "输入课程内容…",
    m04EditorBlockType: "段落样式",
    m04EditorParagraph: "正文",
    m04EditorHeading2: "大标题",
    m04EditorHeading3: "中标题",
    m04EditorHeading4: "小标题",
    m04EditorBold: "加粗",
    m04EditorItalic: "斜体",
    m04EditorUnderline: "下划线",
    m04EditorStrike: "删除线",
    m04EditorTextColor: "文字颜色",
    m04EditorHighlight: "背景高亮",
    m04EditorColorDefault: "默认颜色",
    m04EditorHighlightNone: "无高亮",
    m04EditorFontSize: "字号",
    m04EditorFontSizeSmall: "小",
    m04EditorFontSizeNormal: "正常（默认）",
    m04EditorFontSizeLarge: "大",
    m04EditorFontSizeXLarge: "特大",
    m04EditorBulletList: "项目符号列表",
    m04EditorOrderedList: "编号列表",
    m04EditorTable: "表格",
    m04EditorTableInsert: "插入 3 × 3 表格",
    m04EditorTableAddRow: "在下方添加行",
    m04EditorTableAddColumn: "在右侧添加列",
    m04EditorTableDeleteRow: "删除此行",
    m04EditorTableDeleteColumn: "删除此列",
    m04EditorTableDelete: "删除整个表格",
    m04EditorBlockquote: "引用",
    m04EditorHorizontalRule: "分隔线",
    m04EditorLink: "链接",
    m04EditorLinkTitle: "添加链接",
    m04EditorLinkDescription:
      "仅支持以 https:// 或 mailto: 开头的地址。学员会在新标签页中打开链接。",
    m04EditorLinkUrl: "链接地址",
    m04EditorLinkInvalid:
      "地址无效。请使用 https://… 或 mailto:name@example.com 格式。",
    m04EditorLinkApply: "添加链接",
    m04EditorLinkRemove: "移除链接",
    m04EditorImage: "插入图片",
    m04EditorImageUploading: "正在上传图片…",
    m04EditorImageUploadFailed: "图片上传失败 — 重试或移除",
    m04EditorImageRetry: "重试",
    m04EditorImageRemove: "移除",
    m04EditorImageUnavailable: "图片暂时无法显示",
    m04EditorUndo: "撤销",
    m04EditorRedo: "重做",
    m04EditorExternalImage:
      "从其他网站粘贴的图片未被添加。请先将图片保存到设备，再上传以保留。",
    m04EditorRemovedFormatting: "已移除粘贴内容中不支持的部分格式。",
    m04ColorGray: "灰色",
    m04ColorRed: "红色",
    m04ColorOrange: "橙色",
    m04ColorYellow: "黄色",
    m04ColorGreen: "绿色",
    m04ColorTeal: "青色",
    m04ColorBlue: "蓝色",
    m04ColorPurple: "紫色",
    m04ColorPink: "粉色",

    m04UploadPick: "选择文件",
    m04UploadDropTitle: "将文件拖放到此处",
    m04UploadDropHint: "或点击“选择文件”。每次最多 {max} 个文件。",
    m04UploadDropActive: "松开即可上传",
    m04UploadAccepted: "支持格式：{formats}",
    m04UploadBatchLimit:
      "每次最多添加 {max} 个文件。其余 {count} 个文件未添加，请稍后重新选择。",
    m04UploadLeaveWarning: "仍有文件正在上传。离开此页面将中断上传。",
    m04UploadStatusWaiting: "等待中",
    m04UploadStatusUploading: "正在上传",
    m04UploadStatusUploadingPercent: "正在上传 {percent}",
    m04UploadStatusChecking: "正在检查",
    m04UploadStatusStillChecking: "仍在检查，完成后文件会自动出现",
    m04UploadStatusReady: "已就绪",
    m04UploadStatusRejected: "已拒绝：{reason}",
    m04UploadStatusFailed: "上传失败：{reason}",
    m04UploadStatusServerRetrying: "文件尚未处理完成，系统会自动重试",
    m04UploadStatusCancelled: "已取消",
    m04UploadReason_FILE_TYPE_BLOCKED:
      "出于安全原因不接受此类文件（可执行文件、压缩包、旧版或含宏的 Office 文件）。",
    m04UploadReason_FILE_TYPE_NOT_ALLOWED: "暂不支持此格式。",
    m04UploadReason_FILE_TOO_LARGE: "文件过大，此类文件最大为 {max}。",
    m04UploadReason_FILE_TOO_LARGE_GENERIC: "文件超过此类文件允许的大小。",
    m04UploadReason_FILE_EMPTY: "文件为空，没有内容。",
    m04UploadReason_QUOTA_EXCEEDED: "存储空间已满。请删除不再需要的文件。",
    m04UploadReason_UPLOAD_EXPIRED: "上传会话已过期。请点击“重试”重新上传。",
    m04UploadReason_UPLOAD_MISMATCH: "收到的文件不完整。请点击“重试”重新上传。",
    m04UploadReason_TYPE_MISMATCH:
      "文件内容与扩展名不符（例如其他文件被改名为 .pdf）。",
    m04UploadReason_MACRO_NOT_ALLOWED:
      "文件包含宏，无法接受。请另存为不含宏的格式（.docx、.xlsx、.pptx）。",
    m04UploadReason_IMAGE_TOO_LARGE: "图片分辨率过高。请缩小后重新上传。",
    m04UploadReason_PROCESSING_FAILED: "系统无法处理此文件。请稍后重试。",
    m04UploadReason_NETWORK_ERROR: "网络连接中断。请检查网络后点击“重试”。",
    m04UploadReason_UPLOAD_FAILED: "无法将文件发送到存储。请点击“重试”。",
    m04UploadReason_UNAVAILABLE: "上传功能暂时不可用。请稍后再试。",
    m04UploadReason_UNKNOWN: "出现错误。请点击“重试”。",

    m04TrayTitle: "上传",
    m04TraySummaryActive: "正在上传 {done}/{total} 个文件",
    m04TraySummaryDone: "已完成 {total} 个文件",
    m04TraySummaryIssues: "{count} 个文件需要处理",
    m04TrayCollapse: "收起上传列表",
    m04TrayExpand: "展开上传列表",
    m04TrayClose: "关闭上传列表",
    m04TrayCancel: "取消",
    m04TrayCancelFile: "取消上传 {name}",
    m04TrayRetry: "重试",
    m04TrayRetryFile: "重新上传 {name}",
    m04TrayRemoveFile: "将 {name} 从列表中移除",

    m04PreviewDownload: "下载",
    m04PreviewDownloadToOpen: "下载后打开",
    m04PreviewOpenNewTab: "在新标签页中打开",
    m04PreviewNotSupported: "{format} 文件无法在浏览器中直接预览。",
    m04PreviewOpenWithApp:
      "请下载后使用合适且已更新的软件打开（例如 Microsoft Office、WPS Office 或 LibreOffice）。",
    m04PreviewNoDownload: "此文件不允许下载。",
    m04PreviewLoading: "正在打开文件…",
    m04PreviewOfficeNote:
      "浏览器快速预览：字体和版式可能与原文件不同。下载可查看原样。",
    m04PreviewTooLarge: "文件太大，无法在浏览器中预览。请下载后打开。",
    m04PreviewRowsTruncated:
      "仅显示 {total} 行中的 {shown} 行。下载可查看全部。",
    m04PreviewDocTruncated: "文档较长，仅显示开头部分。下载可查看全部。",
    m04PreviewEmptyFile: "文件没有可显示的内容。",
    m04PreviewSlide: "第 {index}/{total} 页",
    m04PreviewSheets: "工作表",
    m04PreviewMissingTitle: "服务器上找不到该文件的内容",
    m04PreviewMissingHint:
      "文件可能已被删除或未完整保存，需要由资料管理者重新上传。",
    m04PreviewDeniedTitle: "你暂无权限查看此文件",
    m04PreviewDeniedHint:
      "登录可能已过期，或文件已停止共享。请刷新页面后重试。",
    m04PreviewUnreadableTitle: "无法读取文件内容",
    m04PreviewUnreadableHint:
      "文件可能已损坏或使用旧格式。请下载后用合适的软件打开。",
    m04PreviewNetworkTitle: "无法打开文件",
    m04PreviewNetworkHint: "请检查网络连接后重试。",
    m04PreviewServerTitle: "服务器暂时无法返回文件",
    m04PreviewServerHint: "这通常是暂时性错误，请稍后再试。",
    m04PreviewRetry: "重试",
    m04PreviewTextTruncated: "文件较长，仅显示开头部分。下载即可查看完整内容。",
    m04PreviewPdfHint:
      "看不到 PDF 内容？部分手机无法在页面内显示 PDF，请在新标签页中打开。",
    m04PreviewEmbedInvalid: "此链接无法在此预览。",
    m04FormatGroup_PDF: "PDF",
    m04FormatGroup_WORD: "Word",
    m04FormatGroup_EXCEL: "Excel",
    m04FormatGroup_POWERPOINT: "PowerPoint",
    m04FormatGroup_TEXT: "文本（TXT）",
    m04FormatGroup_CSV: "CSV 表格",
    m04FormatGroup_IMAGE: "图片",
    m04FormatGroup_GIF: "GIF 图片",
    m04FormatGroup_AUDIO: "音频",
    m04FormatGroup_VIDEO: "视频",

    m04QuotaTitle: "存储空间",
    m04QuotaSummary: "已用 {used}，共 {total}",
    m04QuotaUsed: "已用",
    m04QuotaReserved: "上传中预留",
    m04QuotaRemaining: "剩余",
    m04QuotaBanner80: "已使用 {percent} 的存储空间。建议清理不再需要的文件。",
    m04QuotaBanner90:
      "存储空间即将用完（已用 {percent}）。空间用满后将无法上传新文件。",
    m04QuotaBanner100:
      "存储空间已满。无法上传新文件，但仍可正常查看、下载和删除文件。",
    m04QuotaShowLargest: "查看最大的文件",

    m04ComingTitle: "即将推出",
    m04ComingClassDocuments:
      "分享给本班的资料将显示在这里：可从资料库添加，或上传后立即分享给学员。",
    m04ComingClassJournal:
      "每节课的教学日志将显示在这里：编写课程内容、词汇和语法，并发布给学员。",
    m04ComingStudentDocuments:
      "老师分享给本班的资料将显示在这里，供你查看和下载。",
    m04ComingStudentJournal:
      "各节课的教学日志（课程内容、词汇、语法）将显示在这里。",
    m04PickerTitle: "从资料库选择",
    m04ComingPicker: "资料库正在完善中。完成后即可在此选择已上传的文件。",
    // Thông báo M04 (worker, thiết kế 12.6): `m04Notify_{kind}`.
    m04Notify_document_shared: "{className} 有 {count} 份新资料。",
    m04Notify_journal_published: "{className} 课次 {code} 的课堂日志已发布。",
    m04Notify_journal_republished: "{className} 课次 {code} 的课堂日志已更新。",
    m04Notify_journal_unpublished:
      "老师已撤回 {className} 课次 {code} 的课堂日志。",
    m04Notify_journal_hidden_lesson_cancelled:
      "{className} 课次 {code} 已取消，该课次的课堂日志已隐藏。",
    m04Notify_journal_schedule_failed:
      "{className} 课次 {code} 的课堂日志未能按预定时间发布。打开查看原因并重新发布。",
    m04Notify_object_rejected:
      "您上传的一个文件无法使用。打开查看原因并重新上传。",
    m04Notify_object_failed: "您上传的一个文件处理失败。打开重新上传。",
    m04Notify_quota_80: "资料库已使用 {count}% 空间。",
    m04Notify_quota_90: "资料库已使用 {count}% 空间，即将用完。",
    m04Notify_quota_100: "资料库空间已满。清理文件之前无法上传新文件。",
  },
} as const;
