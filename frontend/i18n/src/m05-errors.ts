/**
 * Thông báo mã lỗi M05 (`m05ErrorCodes` ở @qllh/domain) và lý do không nộp được
 * (`SubmitBlockReason` → `m05SubmitBlocked_*`). Thuộc phần nền — sửa theo
 * docs/02-tong-quan/m05-phan-cong.md. Khóa phải có đủ vi/en/zh-CN.
 */
export const m05Errors = {
  vi: {
    err_ASSIGNMENT_NOT_FOUND: "Không tìm thấy bài tập.",
    err_ASSIGNMENT_NOT_PUBLISHABLE:
      "Bài tập chưa đủ thông tin để công bố. Hãy bổ sung các mục còn thiếu.",
    err_ASSIGNMENT_DRAFT_STALE:
      "Đề vừa được sửa ở nơi khác. Hãy xem bản mới nhất trước khi sửa tiếp.",
    err_ASSIGNMENT_FILE_LIMIT:
      "Tệp đề bài vượt giới hạn số lượng hoặc dung lượng.",
    err_ASSIGNMENT_ALREADY_PUBLISHED: "Bài tập này đã được công bố.",
    err_ASSIGNMENT_NOT_OPEN: "Bài tập không còn nhận bài.",
    err_ASSIGNMENT_STATE_INVALID:
      "Không thực hiện được với trạng thái hiện tại của bài tập.",
    err_DUE_IN_PAST: "Hạn nộp phải ở tương lai.",
    err_GRADE_CONFIG_LOCKED:
      "Đã có bài được chấm nên không đổi được cách chấm và thang điểm.",
    err_TARGET_NOT_FOUND: "Học viên không được giao bài này.",
    err_TARGET_NOT_ELIGIBLE: "Học viên này không nhận bài mới được lúc này.",
    err_SUBMISSION_NOT_FOUND: "Không tìm thấy bài làm.",
    err_SUBMISSION_CLOSED: "Bài tập này hiện không nhận bài nộp của bạn.",
    err_SUBMISSION_DRAFT_STALE:
      "Bài làm vừa được sửa ở thiết bị khác. Hãy xem bản mới nhất trước khi sửa tiếp.",
    err_SUBMISSION_EMPTY: "Bài làm chưa có nội dung.",
    err_SUBMISSION_FORM_NOT_ALLOWED:
      "Giáo viên không nhận hình thức nộp này cho bài tập.",
    err_SUBMISSION_LIMIT: "Vượt giới hạn số lượng hoặc dung lượng cho phép.",
    err_MEMBER_NOT_ACTIVE:
      "Bạn đang tạm nghỉ hoặc không còn trong lớp nên chưa nộp được bài.",
    err_RESUBMIT_EXISTS:
      "Học viên đang có một yêu cầu nộp lại chưa hoàn thành.",
    err_RESUBMIT_NOT_OPEN: "Yêu cầu nộp lại này đã kết thúc.",
    err_GRADE_NOT_FOUND: "Không tìm thấy kết quả.",
    err_SCORE_OUT_OF_RANGE:
      "Điểm phải từ 0 tới thang điểm, tối đa hai chữ số thập phân.",
    err_GRADE_INCOMPLETE: "Kết quả còn thiếu phần bắt buộc nên chưa trả được.",
    err_GRADE_MODE_MISMATCH: "Kết quả không khớp cách chấm của bài tập.",
    err_GRADE_DRAFT_STALE:
      "Phần chấm vừa được sửa ở nơi khác. Hãy xem bản mới nhất trước khi sửa tiếp.",
    err_GRADE_ALREADY_RETURNED:
      "Kết quả này đã trả cho học viên. Dùng Sửa kết quả để thay đổi.",
    err_CHANGE_REASON_REQUIRED: "Hãy ghi lý do sửa kết quả.",
    err_DISPUTE_NOT_FOUND: "Không tìm thấy đề nghị xem lại.",
    err_DISPUTE_NOT_PENDING:
      "Đề nghị này đã được rút hoặc đã có trả lời. Điểm chưa thay đổi.",
    err_DISPUTE_EXISTS: "Kết quả này đang có một đề nghị xem lại chờ trả lời.",

    m05SubmitBlocked_WORKSPACE_LOCKED: "Lớp tạm khóa nên chưa nộp được bài.",
    m05SubmitBlocked_CLASS_NOT_ACTIVE:
      "Lớp đã kết thúc nên không nhận bài nữa.",
    m05SubmitBlocked_MEMBER_NOT_ACTIVE:
      "Bạn đang tạm nghỉ. Bạn xem được bài nhưng chưa nộp được.",
    m05SubmitBlocked_TARGET_REVOKED: "Bạn không còn được giao bài này.",
    m05SubmitBlocked_ASSIGNMENT_CLOSED: "Giáo viên đã đóng nhận bài.",
    m05SubmitBlocked_DEADLINE_PASSED:
      "Đã hết hạn nộp. Hãy liên hệ giáo viên nếu bạn cần thêm thời gian.",
    m05SubmitBlocked_ALREADY_SUBMITTED_LATE:
      "Đã hết hạn nên không thay được bài đã nộp.",
    m05SubmitBlocked_RETURNED_NEEDS_RESUBMIT:
      "Bài đã có kết quả. Bạn chỉ nộp lại được khi giáo viên yêu cầu.",
    m05SubmitBlocked_QUIZ_ATTEMPT_LIMIT: "Đã dùng hết số lượt làm bài.",
    m05SubmitBlocked_QUIZ_TIME_EXPIRED: "Đã hết thời gian làm bài.",
    m05SubmitBlocked_REPLACEMENT_LIMIT:
      "Bạn đã thay bài đủ số lần cho phép. Hãy liên hệ giáo viên.",
  },
  en: {
    err_ASSIGNMENT_NOT_FOUND: "Assignment not found.",
    err_ASSIGNMENT_NOT_PUBLISHABLE:
      "This assignment isn't ready to publish. Please complete the missing items.",
    err_ASSIGNMENT_DRAFT_STALE:
      "The assignment was just edited elsewhere. Review the latest version before continuing.",
    err_ASSIGNMENT_FILE_LIMIT:
      "The assignment files exceed the allowed number or size.",
    err_ASSIGNMENT_ALREADY_PUBLISHED: "This assignment is already published.",
    err_ASSIGNMENT_NOT_OPEN: "This assignment no longer accepts work.",
    err_ASSIGNMENT_STATE_INVALID:
      "This isn't possible in the assignment's current status.",
    err_DUE_IN_PAST: "The due date must be in the future.",
    err_GRADE_CONFIG_LOCKED:
      "Some work has been graded, so the grading method and scale can't change.",
    err_TARGET_NOT_FOUND: "This assignment isn't assigned to the student.",
    err_TARGET_NOT_ELIGIBLE: "This student can't receive new work right now.",
    err_SUBMISSION_NOT_FOUND: "Work not found.",
    err_SUBMISSION_CLOSED:
      "This assignment isn't accepting your work right now.",
    err_SUBMISSION_DRAFT_STALE:
      "Your work was just edited on another device. Review the latest version before continuing.",
    err_SUBMISSION_EMPTY: "Your work is empty.",
    err_SUBMISSION_FORM_NOT_ALLOWED:
      "Your teacher doesn't accept this type of work for the assignment.",
    err_SUBMISSION_LIMIT: "This exceeds the allowed number or size.",
    err_MEMBER_NOT_ACTIVE:
      "You're on a break or no longer in the class, so you can't submit yet.",
    err_RESUBMIT_EXISTS:
      "The student already has an open resubmission request.",
    err_RESUBMIT_NOT_OPEN: "This resubmission request has ended.",
    err_GRADE_NOT_FOUND: "Result not found.",
    err_SCORE_OUT_OF_RANGE:
      "The score must be between 0 and the maximum, with at most two decimals.",
    err_GRADE_INCOMPLETE:
      "The result is missing a required part, so it can't be returned yet.",
    err_GRADE_MODE_MISMATCH:
      "The result doesn't match the assignment's grading method.",
    err_GRADE_DRAFT_STALE:
      "The grading was just edited elsewhere. Review the latest version before continuing.",
    err_GRADE_ALREADY_RETURNED:
      "This result was already returned to the student. Use Edit result to change it.",
    err_CHANGE_REASON_REQUIRED: "Please give a reason for changing the result.",
    err_DISPUTE_NOT_FOUND: "Review request not found.",
    err_DISPUTE_NOT_PENDING:
      "This request was withdrawn or already answered. The result has not changed.",
    err_DISPUTE_EXISTS: "This result already has a pending review request.",

    m05SubmitBlocked_WORKSPACE_LOCKED:
      "The class is temporarily locked, so you can't submit yet.",
    m05SubmitBlocked_CLASS_NOT_ACTIVE:
      "The class has ended and no longer accepts work.",
    m05SubmitBlocked_MEMBER_NOT_ACTIVE:
      "You're on a break. You can view the assignment but not submit.",
    m05SubmitBlocked_TARGET_REVOKED:
      "This assignment is no longer assigned to you.",
    m05SubmitBlocked_ASSIGNMENT_CLOSED:
      "Your teacher has stopped accepting work.",
    m05SubmitBlocked_DEADLINE_PASSED:
      "The due date has passed. Contact your teacher if you need more time.",
    m05SubmitBlocked_ALREADY_SUBMITTED_LATE:
      "The due date has passed, so submitted work can't be replaced.",
    m05SubmitBlocked_RETURNED_NEEDS_RESUBMIT:
      "Your work has a result. You can resubmit only when your teacher asks.",
    m05SubmitBlocked_QUIZ_ATTEMPT_LIMIT:
      "All available attempts have been used.",
    m05SubmitBlocked_QUIZ_TIME_EXPIRED: "Time for this attempt has expired.",
    m05SubmitBlocked_REPLACEMENT_LIMIT:
      "You've replaced your work the maximum number of times. Contact your teacher.",
  },
  "zh-CN": {
    err_ASSIGNMENT_NOT_FOUND: "找不到该作业。",
    err_ASSIGNMENT_NOT_PUBLISHABLE:
      "作业信息不完整，暂时无法发布。请补充缺少的内容。",
    err_ASSIGNMENT_DRAFT_STALE:
      "题目刚刚在别处被修改。请先查看最新版本再继续。",
    err_ASSIGNMENT_FILE_LIMIT: "题目文件超出数量或大小限制。",
    err_ASSIGNMENT_ALREADY_PUBLISHED: "该作业已发布。",
    err_ASSIGNMENT_NOT_OPEN: "该作业已停止接收。",
    err_ASSIGNMENT_STATE_INVALID: "作业当前状态下无法执行此操作。",
    err_DUE_IN_PAST: "截止时间必须晚于现在。",
    err_GRADE_CONFIG_LOCKED: "已有作业被批改，不能再更改评分方式和满分。",
    err_TARGET_NOT_FOUND: "该学员没有被布置此作业。",
    err_TARGET_NOT_ELIGIBLE: "该学员目前不能接收新作业。",
    err_SUBMISSION_NOT_FOUND: "找不到作答内容。",
    err_SUBMISSION_CLOSED: "该作业目前不接收你的提交。",
    err_SUBMISSION_DRAFT_STALE:
      "作答内容刚刚在其他设备上被修改。请先查看最新版本再继续。",
    err_SUBMISSION_EMPTY: "作答内容为空。",
    err_SUBMISSION_FORM_NOT_ALLOWED: "老师不接受以这种形式提交该作业。",
    err_SUBMISSION_LIMIT: "超出允许的数量或大小。",
    err_MEMBER_NOT_ACTIVE: "你正在休学或已不在班级，暂时无法提交。",
    err_RESUBMIT_EXISTS: "该学员已有一个未完成的重交要求。",
    err_RESUBMIT_NOT_OPEN: "该重交要求已结束。",
    err_GRADE_NOT_FOUND: "找不到成绩。",
    err_SCORE_OUT_OF_RANGE: "分数必须在 0 到满分之间，最多两位小数。",
    err_GRADE_INCOMPLETE: "成绩缺少必填内容，暂时无法发还。",
    err_GRADE_MODE_MISMATCH: "成绩与作业的评分方式不符。",
    err_GRADE_DRAFT_STALE: "批改内容刚刚在别处被修改。请先查看最新版本再继续。",
    err_GRADE_ALREADY_RETURNED: "该成绩已发还学员。请使用“修改成绩”。",
    err_CHANGE_REASON_REQUIRED: "请填写修改成绩的原因。",
    err_DISPUTE_NOT_FOUND: "找不到复核申请。",
    err_DISPUTE_NOT_PENDING: "该申请已撤回或已有回复。成绩没有变化。",
    err_DISPUTE_EXISTS: "该成绩已有一个待处理的复核申请。",

    m05SubmitBlocked_WORKSPACE_LOCKED: "班级暂时锁定，无法提交。",
    m05SubmitBlocked_CLASS_NOT_ACTIVE: "班级已结束，不再接收作业。",
    m05SubmitBlocked_MEMBER_NOT_ACTIVE: "你正在休学，可以查看作业但不能提交。",
    m05SubmitBlocked_TARGET_REVOKED: "该作业已不再布置给你。",
    m05SubmitBlocked_ASSIGNMENT_CLOSED: "老师已停止接收作业。",
    m05SubmitBlocked_DEADLINE_PASSED:
      "已过截止时间。如需更多时间，请联系老师。",
    m05SubmitBlocked_ALREADY_SUBMITTED_LATE:
      "已过截止时间，不能替换已提交的作业。",
    m05SubmitBlocked_RETURNED_NEEDS_RESUBMIT:
      "作业已有成绩。只有老师要求时才能重新提交。",
    m05SubmitBlocked_QUIZ_ATTEMPT_LIMIT: "已用完可作答次数。",
    m05SubmitBlocked_QUIZ_TIME_EXPIRED: "本次作答时间已结束。",
    m05SubmitBlocked_REPLACEMENT_LIMIT: "替换次数已达上限，请联系老师。",
  },
} as const;
