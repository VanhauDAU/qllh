/**
 * Chữ dùng chung M05: tên loại/trạng thái, thông báo (`m05Notify_{kind}`), cấu
 * hình Admin. Thuộc phần nền. Không lộ từ kỹ thuật (revision, attempt, target).
 */
export const m05Shared = {
  vi: {
    m05Kind_VOCABULARY: "Từ vựng",
    m05Kind_GRAMMAR: "Ngữ pháp",
    m05Kind_LISTENING: "Nghe",
    m05Kind_SPEAKING: "Nói",
    m05Kind_READING: "Đọc",
    m05Kind_WRITING: "Viết",
    m05Kind_MIXED: "Tổng hợp",
    m05Kind_OTHER: "Khác",
    m05Status_DRAFT: "Nháp",
    m05Status_PUBLISHED: "Đang mở",
    m05Status_CLOSED: "Đã đóng",
    m05Status_WITHDRAWN: "Đã thu hồi",
    m05Form_TEXT: "Văn bản",
    m05Form_FILE: "Tệp hoặc ghi âm",
    m05Form_LINK: "Liên kết",
    m05GradeMode_NUMERIC: "Điểm số",
    m05GradeMode_PASS_FAIL: "Đạt / Chưa đạt",
    m05GradeMode_FEEDBACK_ONLY: "Chỉ nhận xét",
    m05Grade_PASSED: "Đạt",
    m05Grade_FAILED: "Chưa đạt",
    m05Grade_COMMENTED: "Đã nhận xét",
    m05SubmissionState_NOT_ASSIGNED: "Chưa giao",
    m05SubmissionState_NOT_SUBMITTED: "Chưa nộp",
    m05SubmissionState_OVERDUE: "Quá hạn",
    m05SubmissionState_SUBMITTED: "Đã nộp",
    m05SubmissionState_SUBMITTED_LATE: "Nộp muộn",
    m05SubmissionState_RESUBMIT: "Cần nộp lại",
    m05SubmissionState_RETURNED: "Đã có kết quả",
    m05NoDue: "Không giới hạn thời gian",
    m05ComingMemberAssignments:
      "Bài tập giáo viên giao và bài bạn đã nộp sẽ hiện ở đây.",
    m05ComingMemberResults: "Kết quả giáo viên đã trả sẽ hiện ở đây.",
    m05ComingGradebook: "Bảng điểm theo học viên và bài tập sẽ hiện ở đây.",
    m05QuotaSubmissions: "Trong đó bài nộp: {size}",
    m04UploadReason_CLASS_QUOTA_EXCEEDED:
      "Lớp tạm hết chỗ lưu tệp. Hãy báo giáo viên.",

    m03CompletionWarn_assignmentsToClose:
      "{count, plural, other {# bài tập đang mở sẽ bị đóng, học viên không nộp được nữa.}}",
    m03CompletionWarn_assignmentSchedulesToCancel:
      "{count, plural, other {# bài tập hẹn giờ sẽ bị hủy hẹn và trở lại bản nháp.}}",
    m03CompletionWarn_submissionsUngraded:
      "{count, plural, other {# bài nộp chưa chấm. Bạn vẫn chấm được sau khi kết thúc lớp.}}",
    m03CompletionWarn_gradesNotReturned:
      "{count, plural, other {# kết quả chấm chưa trả cho học viên.}}",

    m05Notify_assignment_published:
      "{count, plural, =0 {Lớp {className} có bài tập mới {code}.} other {Lớp {className} có # bài tập đang mở cho bạn.}}",
    m05Notify_assignment_due_changed:
      "Hạn nộp bài tập {code} của lớp {className} đã thay đổi.",
    m05Notify_assignment_changed:
      "Giáo viên vừa đổi yêu cầu bài tập {code} của lớp {className}.",
    m05Notify_assignment_withdrawn:
      "Bài tập {code} của lớp {className} đã được thu hồi.",
    m05Notify_assignment_due_24h:
      "Còn khoảng 1 ngày để nộp bài tập {code} của lớp {className}.",
    m05Notify_assignment_due_1h:
      "Còn khoảng 1 giờ để nộp bài tập {code} của lớp {className}.",
    m05Notify_submission_resubmit_requested:
      "Giáo viên yêu cầu bạn nộp lại bài tập {code} của lớp {className}.",
    m05Notify_submission_received:
      "Lớp {className} có {count} bài vừa nộp cho bài tập {code}.",
    m05Notify_grade_returned:
      "Bài tập {code} của lớp {className} đã có kết quả.",
    m05Notify_grade_corrected:
      "Kết quả bài tập {code} của lớp {className} đã được cập nhật.",
    m05Notify_grade_dispute_opened:
      "Một học viên lớp {className} đề nghị xem lại kết quả bài tập {code}.",
    m05Notify_grade_dispute_resolved:
      "Giáo viên đã trả lời đề nghị xem lại bài tập {code} của lớp {className}.",
    m05Notify_assignment_publish_failed:
      "Không công bố được bài tập {code} của lớp {className} theo lịch hẹn. Mở để xem lý do.",

    m05SettingOn: "Bật",
    m05SettingOff: "Tắt",
    m05Setting_assignment_reminders_enabled: "Nhắc hạn nộp (24 giờ và 1 giờ)",
    m05SettingsTitle: "Bài tập và chấm điểm",
    m05SettingsDescription:
      "Giới hạn áp dụng cho mọi giáo viên. Không vượt được quy tắc lưu trữ V1.",
    m05Setting_assignment_max_files: "Số tệp đề bài tối đa",
    m05Setting_assignment_max_file_bytes: "Dung lượng mỗi tệp đề bài",
    m05Setting_assignment_max_total_bytes: "Tổng dung lượng tệp đề bài",
    m05Setting_assignment_max_links: "Số liên kết trong đề",
    m05Setting_assignment_max_body_chars: "Độ dài nội dung đề (ký tự)",
    m05Setting_submission_max_files: "Số tệp mỗi lần nộp",
    m05Setting_submission_max_file_bytes: "Dung lượng mỗi tệp bài nộp",
    m05Setting_submission_max_total_bytes: "Tổng dung lượng mỗi lần nộp",
    m05Setting_submission_max_links: "Số liên kết mỗi lần nộp",
    m05Setting_submission_max_text_chars: "Độ dài bài làm (ký tự)",
    m05Setting_submission_max_replacements: "Số lần thay bài trước hạn",
    m05Setting_grading_max_score_limit: "Thang điểm cao nhất",
    m05Setting_grading_feedback_max_chars: "Độ dài nhận xét (ký tự)",
    m05Setting_grading_attachment_max_files: "Số tệp chữa mỗi kết quả",
    m05Setting_grading_attachment_max_bytes: "Dung lượng mỗi tệp chữa",
    m05Setting_grading_dispute_window_days:
      "Thời gian đề nghị xem lại (0 = tắt)",
  },
  en: {
    m05Kind_VOCABULARY: "Vocabulary",
    m05Kind_GRAMMAR: "Grammar",
    m05Kind_LISTENING: "Listening",
    m05Kind_SPEAKING: "Speaking",
    m05Kind_READING: "Reading",
    m05Kind_WRITING: "Writing",
    m05Kind_MIXED: "Mixed",
    m05Kind_OTHER: "Other",
    m05Status_DRAFT: "Draft",
    m05Status_PUBLISHED: "Open",
    m05Status_CLOSED: "Closed",
    m05Status_WITHDRAWN: "Withdrawn",
    m05Form_TEXT: "Text",
    m05Form_FILE: "File or recording",
    m05Form_LINK: "Link",
    m05GradeMode_NUMERIC: "Score",
    m05GradeMode_PASS_FAIL: "Pass / Not yet",
    m05GradeMode_FEEDBACK_ONLY: "Feedback only",
    m05Grade_PASSED: "Pass",
    m05Grade_FAILED: "Not yet",
    m05Grade_COMMENTED: "Feedback given",
    m05SubmissionState_NOT_ASSIGNED: "Not assigned",
    m05SubmissionState_NOT_SUBMITTED: "Not submitted",
    m05SubmissionState_OVERDUE: "Overdue",
    m05SubmissionState_SUBMITTED: "Submitted",
    m05SubmissionState_SUBMITTED_LATE: "Submitted late",
    m05SubmissionState_RESUBMIT: "Resubmit needed",
    m05SubmissionState_RETURNED: "Result available",
    m05NoDue: "No time limit",
    m05ComingMemberAssignments:
      "Assignments from your teacher and your submitted work will appear here.",
    m05ComingMemberResults:
      "Results returned by your teacher will appear here.",
    m05ComingGradebook: "Results by student and assignment will appear here.",
    m05QuotaSubmissions: "Submissions: {size}",
    m04UploadReason_CLASS_QUOTA_EXCEEDED:
      "The class has run out of file storage. Please tell your teacher.",

    m03CompletionWarn_assignmentsToClose:
      "{count, plural, one {# open assignment will close and students can no longer submit.} other {# open assignments will close and students can no longer submit.}}",
    m03CompletionWarn_assignmentSchedulesToCancel:
      "{count, plural, one {# scheduled assignment will be unscheduled and go back to draft.} other {# scheduled assignments will be unscheduled and go back to draft.}}",
    m03CompletionWarn_submissionsUngraded:
      "{count, plural, one {# submission is not graded yet. You can still grade it after the class ends.} other {# submissions are not graded yet. You can still grade them after the class ends.}}",
    m03CompletionWarn_gradesNotReturned:
      "{count, plural, one {# grade has not been returned to the student.} other {# grades have not been returned to students.}}",

    m05Notify_assignment_published:
      "{count, plural, =0 {{className} has a new assignment {code}.} other {{className} has # open assignments for you.}}",
    m05Notify_assignment_due_changed:
      "The due date of assignment {code} in {className} has changed.",
    m05Notify_assignment_changed:
      "Your teacher changed the instructions of assignment {code} in {className}.",
    m05Notify_assignment_withdrawn:
      "Assignment {code} in {className} was withdrawn.",
    m05Notify_assignment_due_24h:
      "About 1 day left to submit assignment {code} in {className}.",
    m05Notify_assignment_due_1h:
      "About 1 hour left to submit assignment {code} in {className}.",
    m05Notify_submission_resubmit_requested:
      "Your teacher asked you to resubmit assignment {code} in {className}.",
    m05Notify_submission_received:
      "{className}: {count, plural, one {# new submission} other {# new submissions}} for assignment {code}.",
    m05Notify_grade_returned:
      "The result of assignment {code} in {className} is available.",
    m05Notify_grade_corrected:
      "The result of assignment {code} in {className} was updated.",
    m05Notify_grade_dispute_opened:
      "A student in {className} asked you to review the result of assignment {code}.",
    m05Notify_grade_dispute_resolved:
      "Your teacher answered your review request for assignment {code} in {className}.",
    m05Notify_assignment_publish_failed:
      "Assignment {code} in {className} couldn't be published as scheduled. Open it to see why.",

    m05SettingOn: "On",
    m05SettingOff: "Off",
    m05Setting_assignment_reminders_enabled:
      "Due date reminders (24 h and 1 h)",
    m05SettingsTitle: "Assignments and grading",
    m05SettingsDescription:
      "Limits for every teacher. They can't exceed storage rules V1.",
    m05Setting_assignment_max_files: "Files per assignment",
    m05Setting_assignment_max_file_bytes: "Size per assignment file",
    m05Setting_assignment_max_total_bytes: "Total size of assignment files",
    m05Setting_assignment_max_links: "Links per assignment",
    m05Setting_assignment_max_body_chars: "Assignment text length (characters)",
    m05Setting_submission_max_files: "Files per submission",
    m05Setting_submission_max_file_bytes: "Size per submitted file",
    m05Setting_submission_max_total_bytes: "Total size per submission",
    m05Setting_submission_max_links: "Links per submission",
    m05Setting_submission_max_text_chars: "Submission length (characters)",
    m05Setting_submission_max_replacements: "Replacements before the due date",
    m05Setting_grading_max_score_limit: "Highest score scale",
    m05Setting_grading_feedback_max_chars: "Feedback length (characters)",
    m05Setting_grading_attachment_max_files: "Feedback files per result",
    m05Setting_grading_attachment_max_bytes: "Size per feedback file",
    m05Setting_grading_dispute_window_days: "Review request window (0 = off)",
  },
  "zh-CN": {
    m05Kind_VOCABULARY: "词汇",
    m05Kind_GRAMMAR: "语法",
    m05Kind_LISTENING: "听力",
    m05Kind_SPEAKING: "口语",
    m05Kind_READING: "阅读",
    m05Kind_WRITING: "写作",
    m05Kind_MIXED: "综合",
    m05Kind_OTHER: "其他",
    m05Status_DRAFT: "草稿",
    m05Status_PUBLISHED: "进行中",
    m05Status_CLOSED: "已关闭",
    m05Status_WITHDRAWN: "已撤回",
    m05Form_TEXT: "文字",
    m05Form_FILE: "文件或录音",
    m05Form_LINK: "链接",
    m05GradeMode_NUMERIC: "分数",
    m05GradeMode_PASS_FAIL: "达标 / 未达标",
    m05GradeMode_FEEDBACK_ONLY: "仅评语",
    m05Grade_PASSED: "达标",
    m05Grade_FAILED: "未达标",
    m05Grade_COMMENTED: "已评语",
    m05SubmissionState_NOT_ASSIGNED: "未布置",
    m05SubmissionState_NOT_SUBMITTED: "未提交",
    m05SubmissionState_OVERDUE: "已逾期",
    m05SubmissionState_SUBMITTED: "已提交",
    m05SubmissionState_SUBMITTED_LATE: "迟交",
    m05SubmissionState_RESUBMIT: "需要重交",
    m05SubmissionState_RETURNED: "已有成绩",
    m05NoDue: "不限时间",
    m05ComingMemberAssignments: "老师布置的作业和你提交的内容将显示在这里。",
    m05ComingMemberResults: "老师发还的成绩将显示在这里。",
    m05ComingGradebook: "按学员和作业汇总的成绩将显示在这里。",
    m05QuotaSubmissions: "其中提交的作业：{size}",
    m04UploadReason_CLASS_QUOTA_EXCEEDED:
      "班级的文件存储空间已满，请告诉老师。",

    m03CompletionWarn_assignmentsToClose:
      "{count, plural, other {# 个进行中的作业将关闭，学员无法再提交。}}",
    m03CompletionWarn_assignmentSchedulesToCancel:
      "{count, plural, other {# 个定时作业将取消定时并恢复为草稿。}}",
    m03CompletionWarn_submissionsUngraded:
      "{count, plural, other {# 份提交尚未批改，结课后仍可批改。}}",
    m03CompletionWarn_gradesNotReturned:
      "{count, plural, other {# 个成绩尚未发还给学员。}}",

    m05Notify_assignment_published:
      "{count, plural, =0 {{className}有新作业 {code}。} other {{className}有 # 个作业等你完成。}}",
    m05Notify_assignment_due_changed:
      "{className}作业 {code} 的截止时间已更改。",
    m05Notify_assignment_changed: "老师修改了{className}作业 {code} 的要求。",
    m05Notify_assignment_withdrawn: "{className}的作业 {code} 已撤回。",
    m05Notify_assignment_due_24h: "距离{className}作业 {code} 截止约剩 1 天。",
    m05Notify_assignment_due_1h: "距离{className}作业 {code} 截止约剩 1 小时。",
    m05Notify_submission_resubmit_requested:
      "老师要求你重新提交{className}的作业 {code}。",
    m05Notify_submission_received:
      "{className}的作业 {code} 有 {count} 份新提交。",
    m05Notify_grade_returned: "{className}作业 {code} 的成绩已发还。",
    m05Notify_grade_corrected: "{className}作业 {code} 的成绩已更新。",
    m05Notify_grade_dispute_opened:
      "{className}的一名学员申请复核作业 {code} 的成绩。",
    m05Notify_grade_dispute_resolved:
      "老师已回复你对{className}作业 {code} 的复核申请。",
    m05Notify_assignment_publish_failed:
      "{className}的作业 {code} 未能按计划发布。打开查看原因。",

    m05SettingOn: "开启",
    m05SettingOff: "关闭",
    m05Setting_assignment_reminders_enabled: "截止提醒（24 小时和 1 小时）",
    m05SettingsTitle: "作业与批改",
    m05SettingsDescription: "适用于所有老师的限制，不能超过存储规则 V1。",
    m05Setting_assignment_max_files: "题目文件数量上限",
    m05Setting_assignment_max_file_bytes: "单个题目文件大小",
    m05Setting_assignment_max_total_bytes: "题目文件总大小",
    m05Setting_assignment_max_links: "题目链接数量",
    m05Setting_assignment_max_body_chars: "题目内容长度（字符）",
    m05Setting_submission_max_files: "每次提交的文件数量",
    m05Setting_submission_max_file_bytes: "单个提交文件大小",
    m05Setting_submission_max_total_bytes: "每次提交的总大小",
    m05Setting_submission_max_links: "每次提交的链接数量",
    m05Setting_submission_max_text_chars: "作答长度（字符）",
    m05Setting_submission_max_replacements: "截止前可替换次数",
    m05Setting_grading_max_score_limit: "最高满分",
    m05Setting_grading_feedback_max_chars: "评语长度（字符）",
    m05Setting_grading_attachment_max_files: "每个成绩的批改文件数量",
    m05Setting_grading_attachment_max_bytes: "单个批改文件大小",
    m05Setting_grading_dispute_window_days: "申请复核期限（0 = 关闭）",
  },
} as const;
