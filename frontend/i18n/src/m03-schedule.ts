/**
 * Chuỗi M03 — phần Lịch học (Claude). Khóa bắt đầu bằng `m03Schedule`; đủ vi/en/zh-CN.
 * Đã gộp sẵn trong index.ts: chỉ sửa file này (m03-phan-cong.md mục 3).
 */
export const m03Schedule = {
  vi: {
    m03ScheduleLessons: "Các buổi học",
    m03ScheduleTimezoneNote: "Giờ hiển thị theo múi giờ lớp: {timezone}",
    m03ScheduleStatScheduled: "Đã xếp lịch",
    m03ScheduleStatCompleted: "Đã dạy",
    m03ScheduleStatCancelled: "Đã hủy",
    m03ScheduleStatMakeup: "Buổi bù",
    m03ScheduleStatDrafts: "Nháp",
    m03ScheduleOverdue:
      "{count, plural, other {Có # buổi đã qua giờ nhưng chưa đánh dấu hoàn thành.}}",
    m03ScheduleFilter: "Lọc buổi học",
    m03ScheduleFilterUpcoming: "Sắp tới",
    m03ScheduleFilterPast: "Đã qua",
    m03ScheduleFilterAll: "Tất cả",
    m03ScheduleEmpty: "Chưa có buổi học nào",
    m03ScheduleEmptyHint:
      "Tạo lịch lặp theo tuần hoặc thêm từng buổi. Buổi mới ở dạng nháp cho tới khi bạn công bố.",
    m03ScheduleEmptyRead: "Lớp này chưa có buổi học trong khoảng đang xem.",
    m03ScheduleUntitled: "Buổi học",
    m03ScheduleOnline: "Trực tuyến",
    m03ScheduleNoLink: "Trực tuyến · chưa có link",
    m03ScheduleInPerson: "Trực tiếp",
    m03ScheduleKindMakeup: "Buổi bù",
    m03ScheduleKindExtra: "Bổ sung",
    m03ScheduleActionsFor: "Thao tác cho buổi {code}",
    m03SchedulePublish: "Công bố",
    m03SchedulePublishDrafts: "{count, plural, other {Công bố # buổi nháp}}",
    m03SchedulePublishedAll: "Đã công bố các buổi nháp.",
    m03ScheduleEdit: "Sửa buổi",
    m03ScheduleCopyLink: "Sao chép link họp",
    m03ScheduleLinkCopied: "Đã sao chép link họp.",
    m03ScheduleMarkDone: "Đánh dấu đã dạy",
    m03ScheduleMarkDoneEarly: "Đánh dấu đã dạy (sớm)",
    m03ScheduleReopen: "Mở lại buổi",
    m03ScheduleMakeup: "Tạo buổi bù",
    m03ScheduleRestore: "Khôi phục buổi",
    m03ScheduleHideLesson: "Ẩn khỏi lịch",
    m03ScheduleShowLesson: "Hiện lại trên lịch",
    m03ScheduleLessonHidden: "Đã ẩn khỏi lịch",
    m03ScheduleLessonShown: "Đã hiện lại trên lịch",
    m03ScheduleFilterHidden: "Đã ẩn",
    m03ScheduleNoHiddenLessons: "Chưa có buổi học đã ẩn",
    m03ScheduleCancel: "Hủy buổi",
    m03ScheduleDeleteDraft: "Xóa nháp",
    m03ScheduleDraftDeleted: "Đã xóa buổi nháp.",
    m03ScheduleSelect: "Chọn nhiều",
    m03ScheduleSelectHint: "Chọn các buổi nháp để công bố hoặc xóa cùng lúc.",
    m03ScheduleSelectLesson: "Chọn buổi {code}",
    m03ScheduleSelectedCount:
      "{count, plural, =0 {Chưa chọn buổi nào} other {Đã chọn # buổi nháp}}",
    m03ScheduleSelectAll: "{count, plural, other {Chọn cả # buổi nháp}}",
    m03ScheduleSelectNone: "Bỏ chọn",
    m03ScheduleSelectDone: "Xong",
    m03SchedulePublishSelected: "{count, plural, other {Công bố # buổi}}",
    m03ScheduleDeleteSelected: "{count, plural, other {Xóa # buổi}}",
    m03ScheduleDeleteDraftsTitle: "{count, plural, other {Xóa # buổi nháp?}}",
    m03ScheduleDeleteDraftsHint:
      "Buổi nháp chưa công bố nên học viên không thấy. Đã xóa thì không khôi phục được và mã buổi không được dùng lại. Buổi đã có nhận xét, tài liệu, bài tập hoặc buổi bù sẽ được giữ lại.",
    m03ScheduleDraftsDeleted: "{count, plural, other {Đã xóa # buổi nháp.}}",
    m03ScheduleDraftsKept:
      "{count, plural, other {Giữ lại # buổi đã có dữ liệu liên quan: {codes}}}",
    m03ScheduleCancelLesson: "Hủy buổi {code}",
    m03ScheduleCancelHint:
      "Học viên sẽ được báo buổi bị hủy. Bạn có thể tạo buổi bù hoặc khôi phục sau.",
    m03ScheduleCompleteLesson: "Hoàn thành buổi {code}",
    m03ScheduleNoAttendance: "Buổi này chưa điểm danh",
    m03ScheduleAttendanceMissing: "Còn {count} học viên chưa điểm danh",
    m03ScheduleNoAttendanceHint: "Bạn vẫn kết thúc được và điểm danh sau.",
    m03ScheduleCompleteAnyway: "Vẫn kết thúc",
    m03ScheduleCheckingAttendance: "Đang kiểm tra điểm danh…",
    m03ScheduleAttendanceUnknown:
      "Chưa kiểm tra được buổi này đã điểm danh hay chưa.",
    m03ScheduleCompleteHint:
      "Đánh dấu buổi đã dạy xong. Nếu buổi chưa kết thúc, cần ghi lý do.",
    m03ScheduleReopenLesson: "Mở lại buổi {code}",
    m03ScheduleReopenHint:
      "Đưa buổi về trạng thái đã lên lịch để sửa nhầm lẫn. Lý do được lưu vào lịch sử.",
    m03ScheduleReason: "Lý do",
    m03ScheduleOptional: "không bắt buộc",
    m03ScheduleCreateRecurrence: "Tạo lịch lặp",
    m03ScheduleCreateRecurrenceHint:
      "Chọn các thứ trong tuần và giờ học, xem trước từng buổi rồi tạo. Ngày nghỉ được bỏ qua và không trừ vào số buổi.",
    m03ScheduleStartDate: "Bắt đầu từ ngày",
    m03ScheduleWeekdays: "Học vào các thứ",
    m03ScheduleStartTime: "Giờ bắt đầu",
    m03ScheduleDuration: "Thời lượng (phút)",
    m03ScheduleIntervalWeeks: "Lặp mỗi (tuần)",
    m03ScheduleEnds: "Kết thúc",
    m03ScheduleEndCount: "Sau số buổi",
    m03ScheduleEndUntil: "Vào ngày",
    m03ScheduleNextWeekLabel: "Tuần sau",
    m03ScheduleLastWeek: "Tuần trước",
    m03ScheduleWeeksAhead: "{count} tuần sau",
    m03ScheduleWeeksAgo: "{count} tuần trước",
    m03ScheduleJumpTo: "Chọn ngày để chuyển tới",
    m03ScheduleToday: "Hôm nay",
    m03ScheduleNotify_lessons_published:
      "Lớp {className} vừa công bố {count} buổi học mới.",
    m03ScheduleNotify_lesson_rescheduled:
      "Lớp {className} đổi giờ {count} buổi. Buổi gần nhất: {time}.",
    m03ScheduleNotify_lesson_cancelled:
      "Buổi học lớp {className} lúc {time} đã bị hủy.",
    m03ScheduleNotify_lesson_restored:
      "Buổi học lớp {className} lúc {time} được khôi phục, học như lịch cũ.",
    m03ScheduleNotify_lesson_reminder:
      "Nhắc lịch: lớp {className} học lúc {time}.",
    m03ScheduleNotify_lesson_starting_soon:
      "Lớp {className} sắp bắt đầu lúc {time}.",
    m03ScheduleNotify_lesson_link_missing:
      "Buổi lớp {className} lúc {time} chưa có link học trực tuyến.",
    m03ScheduleNotify_lesson_location_missing:
      "Buổi lớp {className} lúc {time} chưa có địa điểm học.",
    m03ScheduleNotify_membership_paused: "Bạn đang tạm nghỉ lớp {className}.",
    m03ScheduleNotify_membership_returned:
      "Bạn đã quay lại học lớp {className}.",
    m03ScheduleNotify_membership_withdrawn: "Bạn đã thôi học lớp {className}.",
    m03ScheduleNotify_request_submitted_pause:
      "Một học viên lớp {className} xin tạm nghỉ.",
    m03ScheduleNotify_request_submitted_return:
      "Một học viên lớp {className} xin quay lại học.",
    m03ScheduleNotify_request_submitted_withdraw:
      "Một học viên lớp {className} xin thôi học.",
    m03ScheduleNotify_request_approved_pause:
      "Yêu cầu tạm nghỉ lớp {className} đã được duyệt.",
    m03ScheduleNotify_request_approved_return:
      "Yêu cầu quay lại lớp {className} đã được duyệt.",
    m03ScheduleNotify_request_approved_withdraw:
      "Yêu cầu thôi học lớp {className} đã được duyệt.",
    m03ScheduleNotify_request_rejected_pause:
      "Yêu cầu tạm nghỉ lớp {className} chưa được chấp nhận.",
    m03ScheduleNotify_request_rejected_return:
      "Yêu cầu quay lại lớp {className} chưa được chấp nhận.",
    m03ScheduleNotify_request_rejected_withdraw:
      "Yêu cầu thôi học lớp {className} chưa được chấp nhận.",
    m03ScheduleNotify_seat_released:
      "Lớp {className} vừa trống một chỗ và đang có người chờ.",
    m03ScheduleNotify_pause_long:
      "Một học viên lớp {className} đã tạm nghỉ {count} ngày.",
    m03SchedulePeriodMorning: "Sáng",
    m03SchedulePeriodAfternoon: "Chiều",
    m03SchedulePeriodEvening: "Tối",
    m03ScheduleView: "Kiểu xem",
    m03ScheduleViewWeek: "Tuần",
    m03ScheduleViewMonth: "Tháng",
    m03SchedulePrevMonth: "Tháng trước",
    m03ScheduleNextMonth: "Tháng sau",
    m03ScheduleThisMonth: "Tháng này",
    m03ScheduleLastMonthLabel: "Tháng trước",
    m03ScheduleNextMonthLabel: "Tháng sau",
    m03ScheduleMonthsAhead: "{count} tháng sau",
    m03ScheduleMonthsAgo: "{count} tháng trước",
    m03ScheduleMonthEmpty: "Tháng này không có buổi nào",
    m03ScheduleMonthSummary:
      "{count, plural, =0 {Không có buổi nào} other {# buổi}} · {hours} giờ học trong tháng",
    m03ScheduleDayEmpty: "Không có buổi nào trong ngày này",
    m03ScheduleDayLessons: "{count, plural, =0 {Không có buổi} other {# buổi}}",
    m03ScheduleMore: "+{count} buổi",
    m03ScheduleLegend: "Chú thích",
    m03ScheduleLegendOnline: "Học trực tuyến",
    m03ScheduleLegendInPerson: "Học trực tiếp",
    m03ScheduleLegendMakeup: "Học bù",
    m03ScheduleLegendCancelled: "Đã hủy lịch",
    m03ScheduleLegendHoliday: "Ngày nghỉ",
    m03ScheduleLegendDraft: "Nháp (chưa công bố)",
    m03ScheduleLive: "Đang học",
    m03ScheduleLiveNow: "Đang diễn ra",
    m03ScheduleNextLesson: "Buổi tiếp theo",
    m03ScheduleEndsIn: "Kết thúc {time}",
    m03ScheduleCourse: "Khóa học",
    m03ScheduleClass: "Lớp",
    m03ScheduleAllCourses: "Tất cả khóa",
    m03ScheduleStatus: "Trạng thái",
    m03ScheduleAllStatuses: "Tất cả trạng thái",
    m03ScheduleClearFilters: "Xóa lọc",
    m03ScheduleWeekSummary:
      "{count, plural, =0 {Không có buổi nào} other {# buổi}} · {hours} giờ học trong tuần",
    m03ScheduleNoMatch: "Không có buổi phù hợp bộ lọc",
    m03ScheduleNoMatchHint: "Thử chọn khóa, lớp hoặc trạng thái khác.",
    m03ScheduleJoinOpensAt: "Nút vào lớp mở trước giờ học {minutes} phút.",
    m03ScheduleRepeat: "Lặp lại",
    m03ScheduleEveryWeeks:
      "{count, plural, =1 {Mỗi tuần} other {Cách # tuần một lần}}",
    m03SchedulePastStart:
      "Ngày bắt đầu đã qua. Các buổi trước hôm nay sẽ được ghi nhận như buổi đã có — hãy nhập lý do.",
    m03SchedulePastWarning:
      "Có {count} buổi nằm trong quá khứ. Nhập lý do để tạo các buổi này.",
    m03SchedulePastReasonPlaceholder: "Ví dụ: bổ sung lịch các buổi đã dạy",
    m03ScheduleNeedRule: "Chọn thứ học, ngày bắt đầu và giờ học để xem trước.",
    m03ScheduleNeedPreview:
      "Bấm Xem trước để kiểm tra từng buổi trước khi tạo.",
    m03ScheduleNeedPastReason:
      "Nhập lý do cho {count} buổi trong quá khứ để tạo lịch.",
    m03ScheduleNeedDst:
      "Chọn cách xử lý giờ cho {count} buổi bị đổi giờ (DST).",
    m03ScheduleSkipHolidays: "Bỏ qua ngày nghỉ (hệ thống và của bạn)",
    m03SchedulePreview: "Xem trước",
    m03SchedulePreviewCount: "{count, plural, other {# buổi sẽ được tạo}}",
    m03ScheduleViewerTime: "Giờ của bạn: {time}",
    m03ScheduleBatchExceeded:
      "Mỗi lần chỉ tạo tối đa {max} buổi. Hãy rút ngắn khoảng thời gian.",
    m03ScheduleClassExceeded: "Lớp sẽ vượt giới hạn {max} buổi.",
    m03ScheduleHorizonExceeded:
      "Lịch kéo dài quá xa so với hôm nay. Hãy chọn ngày kết thúc sớm hơn.",
    m03ScheduleConflictsStayDraft:
      "{count, plural, other {# buổi trùng giờ với lịch khác sẽ được giữ ở dạng nháp.}}",
    m03ScheduleFlagHoliday: "Ngày nghỉ — bỏ qua",
    m03ScheduleFlagDstSkipped: "Bỏ qua do đổi giờ",
    m03ScheduleFlagDst: "Đổi giờ mùa — cần chọn cách xử lý",
    m03ScheduleFlagConflict: "Trùng lịch lớp {code}",
    m03ScheduleFlagDraftConflict: "Trùng buổi nháp lớp {code}",
    m03ScheduleFlagGap: "Sát giờ buổi khác",
    m03ScheduleFlagStudents:
      "{count, plural, other {# học viên trùng lịch lớp khác}}",
    m03ScheduleFlagPast: "Đã qua",
    m03ScheduleDstChoice: "Cách xử lý đổi giờ",
    m03ScheduleDst_SHIFT_FORWARD: "Dời sang giờ hợp lệ kế tiếp",
    m03ScheduleDst_SKIP: "Bỏ buổi này",
    m03ScheduleDst_EARLIER: "Lần thứ nhất",
    m03ScheduleDst_LATER: "Lần thứ hai",
    m03SchedulePastReason: "Lý do tạo buổi trong quá khứ",
    m03ScheduleCreateDrafts: "Tạo nháp",
    m03ScheduleCreateAndPublish: "Tạo và công bố",
    m03ScheduleCreated:
      "Đã tạo {created} buổi ({published} đã công bố, {drafts} nháp).",
    m03ScheduleAddLesson: "Thêm buổi",
    m03ScheduleAddLessonHint:
      "Buổi bổ sung ngoài lịch lặp. Buổi mới ở dạng nháp cho tới khi công bố.",
    m03ScheduleAddMakeup: "Buổi bù cho {code}",
    m03ScheduleEditLesson: "Sửa buổi {code}",
    m03ScheduleLessonLinkHint:
      "Chỉ áp dụng cho các buổi trong phạm vi đã chọn, không đổi mặc định của lớp. Buổi đã công bố sẽ báo học viên khi link thay đổi.",
    m03ScheduleEditHint:
      "Bạn sẽ thấy các buổi bị ảnh hưởng trước khi lưu. Mã buổi được giữ nguyên.",
    m03ScheduleScope: "Áp dụng cho",
    m03ScheduleScopeThis: "Chỉ buổi này",
    m03ScheduleScopeFollowing: "Buổi này và các buổi sau",
    m03ScheduleScopeAll: "Mọi buổi sắp tới của chuỗi",
    m03ScheduleDate: "Ngày",
    m03ScheduleTitle: "Tiêu đề buổi",
    m03ScheduleImpact:
      "Sẽ thay đổi {count} buổi; bỏ qua {skipped} buổi đã sửa riêng; {absences} báo vắng liên quan.",
    m03ScheduleReviewChanges: "Xem tác động",
    m03ScheduleSave: "Lưu",
    m03ScheduleLessonCreated: "Đã thêm buổi học.",
    m03ScheduleLessonSaved: "Đã lưu thay đổi.",
    m03ScheduleSaveAndPlan: "Lưu và tạo lịch học",
    m03SchedulePlanCreated:
      "{count, plural, other {Đã tạo # buổi nháp theo lịch dự kiến.}}",
    m03SchedulePlanNeedsReview:
      "Lớp đã được tạo. Lịch học cần bạn xem lại trước khi tạo buổi.",
    m03ScheduleTeacherHint:
      "Mọi buổi dạy của các lớp theo tuần hoặc tháng. Bấm vào một buổi để xem chi tiết, sửa, đánh dấu đã dạy hoặc hủy buổi.",
    m03ScheduleWeekOf: "Tuần {from} – {to}",
    m03SchedulePrevWeek: "Tuần trước",
    m03ScheduleNextWeek: "Tuần sau",
    m03ScheduleThisWeek: "Tuần này",
    m03ScheduleFilterClass: "Lọc theo lớp",
    m03ScheduleAllClasses: "Tất cả lớp",
    m03ScheduleWeekEmpty: "Tuần này không có buổi nào",
    m03ScheduleWeekEmptyHint: "Chuyển sang tuần khác hoặc tạo lịch trong lớp.",
    m03ScheduleOpenRoom: "Mở phòng học",
    m03ScheduleHolidays: "Ngày nghỉ",
    m03ScheduleHolidaysHint:
      "Ngày nghỉ được bỏ qua khi tạo lịch lặp và được đánh dấu trên lịch; buổi đã có không tự hủy. Ngày nghỉ hệ thống do quản trị viên đặt.",
    m03ScheduleHolidaysEmpty: "Chưa có ngày nghỉ trong năm này.",
    m03ScheduleHolidaySystem: "Hệ thống",
    m03ScheduleHolidayName: "Tên ngày nghỉ",
    m03ScheduleHolidayAdd: "Thêm",
    m03ScheduleHolidayAdded: "Đã thêm ngày nghỉ.",
    m03ScheduleHolidayDelete: "Xóa ngày nghỉ {name}",
    m03ScheduleYear: "Năm",
    m03ScheduleHolidayTag: "Nghỉ: {name}",
    m03ScheduleOnHoliday: "Trùng ngày nghỉ",
    m03ScheduleOnHolidayTitle: "Ngày nghỉ: {name}",
    m03ScheduleHolidayLessons:
      "{count, plural, other {Có # buổi đã lên lịch rơi vào ngày nghỉ. Buổi học không tự hủy — hãy hủy hoặc dời nếu lớp nghỉ.}}",
    m03ScheduleLessonOnHoliday:
      "Ngày này là ngày nghỉ ({name}). Bạn vẫn tạo/lưu được nếu lớp vẫn học.",
    m03ScheduleHolidaysAdminTitle: "Ngày nghỉ hệ thống",
    m03ScheduleHolidaysAdminHint:
      "Áp dụng cho mọi workspace: được bỏ qua khi tạo lịch lặp và được đánh dấu trên lịch của giáo viên. Không tự hủy buổi đã có.",
    m03ScheduleStudentTitle: "Lịch học của lớp",
    m03ScheduleStudentHint:
      "Các buổi học của bạn theo tuần hoặc tháng. Nút Vào lớp mở trước giờ học ít phút.",
    m03ScheduleStudentEmpty: "Chưa có buổi học",
    m03ScheduleStudentEmptyHint:
      "Khi giáo viên công bố lịch, các buổi học sẽ hiện ở đây.",
    m03ScheduleStudentConflict: "Trùng giờ với lớp khác",
    m03ScheduleJoin: "Vào lớp",
    m03ScheduleDownloadIcs: "Tải lịch (.ics)",
    m03ScheduleLobbyTitle: "Vào lớp học",
    m03ScheduleLobbyAllowed: "Lớp học đang mở. Bấm Vào lớp để tham gia.",
    m03ScheduleLobbyNotOpen: "Lớp chưa mở. Bạn có thể vào từ {opensAt}.",
    m03ScheduleLobbyClosed: "Buổi học đã kết thúc.",
    m03ScheduleLobbyNoLink:
      "Giáo viên chưa thêm link phòng học. Vui lòng liên hệ giáo viên.",
    m03ScheduleLobbyInPerson: "Buổi này học trực tiếp tại: {location}",
    m03ScheduleLobbyLessonInactive: "Buổi học này không còn diễn ra.",
    m03ScheduleLobbyMembershipInactive:
      "Bạn hiện không tham gia lớp này nên không thể vào buổi học.",
    m03ScheduleLobbyClassInactive: "Lớp học hiện không hoạt động.",
    m03ScheduleLobbyAccountInactive: "Tài khoản của bạn hiện không hoạt động.",
    m03ScheduleBackToSchedule: "Về lịch học",
    m03CompletionWarn_lessonsToCancel:
      "{count, plural, other {# buổi sắp tới đã công bố sẽ bị hủy và học viên được báo.}}",
    m03CompletionWarn_draftsToRemove:
      "{count, plural, other {# buổi nháp sắp tới sẽ bị xóa.}}",
    m03CompletionWarn_lessonsWithoutAttendance:
      "{count, plural, other {# buổi đã diễn ra chưa được điểm danh.}}",
    m03CompletionWarn_lessonsNotCompleted:
      "{count, plural, other {# buổi đã qua chưa đánh dấu hoàn thành.}}",
    m03CompletionWarn_programReleasesToCancel:
      "{count, plural, other {# lịch công bố nội dung đang chờ sẽ bị hủy; nội dung đã mở vẫn giữ.}}",
    m03ScheduleProgramDueNow:
      "{count, plural, other {# lịch công bố nội dung sẽ đến hạn ngay theo giờ mới và học viên sẽ xem được. Nếu chưa muốn mở, hãy hủy hẹn ở tab Chương trình trước.}}",
    m03ScheduleNote: "Ghi chú riêng",
    m03ScheduleNoteHint:
      "Chỉ giáo viên trong lớp thấy. Học viên không thấy ghi chú này.",
    m03ScheduleNotePlaceholder: "Ví dụ: nhắc lại bài 3, mang tài liệu in…",
    m03ScheduleNoteSave: "Lưu ghi chú",
    m03ScheduleNoteSaved: "Đã lưu ghi chú",
    m03ScheduleNoteStale:
      "Ghi chú vừa được sửa ở nơi khác. Đã tải lại bản mới nhất.",
    m03ScheduleNoteCount: "{count}/{max} ký tự",
  },
  en: {
    m03ScheduleLessons: "Lessons",
    m03ScheduleTimezoneNote:
      "Times are shown in the class time zone: {timezone}",
    m03ScheduleStatScheduled: "Scheduled",
    m03ScheduleStatCompleted: "Taught",
    m03ScheduleStatCancelled: "Cancelled",
    m03ScheduleStatMakeup: "Make-up",
    m03ScheduleStatDrafts: "Drafts",
    m03ScheduleOverdue:
      "{count, plural, one {# lesson has ended but is not marked as taught.} other {# lessons have ended but are not marked as taught.}}",
    m03ScheduleFilter: "Filter lessons",
    m03ScheduleFilterUpcoming: "Upcoming",
    m03ScheduleFilterPast: "Past",
    m03ScheduleFilterAll: "All",
    m03ScheduleEmpty: "No lessons yet",
    m03ScheduleEmptyHint:
      "Create a weekly schedule or add single lessons. New lessons stay as drafts until you publish them.",
    m03ScheduleEmptyRead: "This class has no lessons in this range.",
    m03ScheduleUntitled: "Lesson",
    m03ScheduleOnline: "Online",
    m03ScheduleNoLink: "Online · no link yet",
    m03ScheduleInPerson: "In person",
    m03ScheduleKindMakeup: "Make-up",
    m03ScheduleKindExtra: "Extra",
    m03ScheduleActionsFor: "Actions for lesson {code}",
    m03SchedulePublish: "Publish",
    m03SchedulePublishDrafts:
      "{count, plural, one {Publish # draft} other {Publish # drafts}}",
    m03SchedulePublishedAll: "Drafts published.",
    m03ScheduleEdit: "Edit lesson",
    m03ScheduleCopyLink: "Copy meeting link",
    m03ScheduleLinkCopied: "Meeting link copied.",
    m03ScheduleMarkDone: "Mark as taught",
    m03ScheduleMarkDoneEarly: "Mark as taught (early)",
    m03ScheduleReopen: "Reopen lesson",
    m03ScheduleMakeup: "Create make-up lesson",
    m03ScheduleRestore: "Restore lesson",
    m03ScheduleHideLesson: "Hide from schedule",
    m03ScheduleShowLesson: "Show on schedule",
    m03ScheduleLessonHidden: "Hidden from schedule",
    m03ScheduleLessonShown: "Shown on schedule",
    m03ScheduleFilterHidden: "Hidden",
    m03ScheduleNoHiddenLessons: "No hidden lessons",
    m03ScheduleCancel: "Cancel lesson",
    m03ScheduleDeleteDraft: "Delete draft",
    m03ScheduleDraftDeleted: "Draft lesson deleted.",
    m03ScheduleSelect: "Select",
    m03ScheduleSelectHint:
      "Select draft lessons to publish or delete together.",
    m03ScheduleSelectLesson: "Select lesson {code}",
    m03ScheduleSelectedCount:
      "{count, plural, =0 {No lessons selected} one {# draft selected} other {# drafts selected}}",
    m03ScheduleSelectAll:
      "{count, plural, one {Select # draft} other {Select all # drafts}}",
    m03ScheduleSelectNone: "Clear",
    m03ScheduleSelectDone: "Done",
    m03SchedulePublishSelected:
      "{count, plural, one {Publish # lesson} other {Publish # lessons}}",
    m03ScheduleDeleteSelected:
      "{count, plural, one {Delete # lesson} other {Delete # lessons}}",
    m03ScheduleDeleteDraftsTitle:
      "{count, plural, one {Delete # draft lesson?} other {Delete # draft lessons?}}",
    m03ScheduleDeleteDraftsHint:
      "Draft lessons are not visible to students. Deleted drafts cannot be restored and their codes are not reused. Lessons that already have feedback, documents, assignments or a make-up lesson are kept.",
    m03ScheduleDraftsDeleted:
      "{count, plural, one {Deleted # draft lesson.} other {Deleted # draft lessons.}}",
    m03ScheduleDraftsKept:
      "{count, plural, one {Kept # lesson with related data: {codes}} other {Kept # lessons with related data: {codes}}}",
    m03ScheduleCancelLesson: "Cancel lesson {code}",
    m03ScheduleCancelHint:
      "Students will be told the lesson is cancelled. You can add a make-up lesson or restore it later.",
    m03ScheduleCompleteLesson: "Complete lesson {code}",
    m03ScheduleNoAttendance: "Attendance hasn't been taken for this lesson",
    m03ScheduleAttendanceMissing:
      "{count, plural, one {# student has} other {# students have}} no attendance yet",
    m03ScheduleNoAttendanceHint:
      "You can still finish now and take attendance later.",
    m03ScheduleCompleteAnyway: "Finish anyway",
    m03ScheduleCheckingAttendance: "Checking attendance…",
    m03ScheduleAttendanceUnknown:
      "Couldn't check whether attendance has been taken.",
    m03ScheduleCompleteHint:
      "Mark the lesson as taught. A reason is required if it has not ended yet.",
    m03ScheduleReopenLesson: "Reopen lesson {code}",
    m03ScheduleReopenHint:
      "Return the lesson to scheduled to fix a mistake. The reason is kept in the history.",
    m03ScheduleReason: "Reason",
    m03ScheduleOptional: "optional",
    m03ScheduleCreateRecurrence: "Create weekly schedule",
    m03ScheduleCreateRecurrenceHint:
      "Pick weekdays and a time, preview every lesson, then create. Holidays are skipped and do not count towards the number of lessons.",
    m03ScheduleStartDate: "Starting on",
    m03ScheduleWeekdays: "Class days",
    m03ScheduleStartTime: "Start time",
    m03ScheduleDuration: "Duration (minutes)",
    m03ScheduleIntervalWeeks: "Repeat every (weeks)",
    m03ScheduleEnds: "Ends",
    m03ScheduleEndCount: "After lessons",
    m03ScheduleEndUntil: "On date",
    m03ScheduleNextWeekLabel: "Next week",
    m03ScheduleLastWeek: "Last week",
    m03ScheduleWeeksAhead: "In {count} weeks",
    m03ScheduleWeeksAgo: "{count} weeks ago",
    m03ScheduleJumpTo: "Pick a date to jump to",
    m03ScheduleToday: "Today",
    m03ScheduleNotify_lessons_published:
      "{className} published {count, plural, one {# new lesson} other {# new lessons}}.",
    m03ScheduleNotify_lesson_rescheduled:
      "{className} moved {count, plural, one {# lesson} other {# lessons}}. Next: {time}.",
    m03ScheduleNotify_lesson_cancelled:
      "The {className} lesson at {time} was cancelled.",
    m03ScheduleNotify_lesson_restored:
      "The {className} lesson at {time} is back on schedule.",
    m03ScheduleNotify_lesson_reminder:
      "Reminder: {className} has a lesson at {time}.",
    m03ScheduleNotify_lesson_starting_soon:
      "{className} starts soon, at {time}.",
    m03ScheduleNotify_lesson_link_missing:
      "The {className} lesson at {time} has no online link yet.",
    m03ScheduleNotify_lesson_location_missing:
      "The {className} lesson at {time} has no location yet.",
    m03ScheduleNotify_membership_paused: "You are on a break from {className}.",
    m03ScheduleNotify_membership_returned: "You are back in {className}.",
    m03ScheduleNotify_membership_withdrawn:
      "You have withdrawn from {className}.",
    m03ScheduleNotify_request_submitted_pause:
      "A student in {className} asked for a break.",
    m03ScheduleNotify_request_submitted_return:
      "A student in {className} asked to come back.",
    m03ScheduleNotify_request_submitted_withdraw:
      "A student in {className} asked to withdraw.",
    m03ScheduleNotify_request_approved_pause:
      "Your break request for {className} was approved.",
    m03ScheduleNotify_request_approved_return:
      "Your return request for {className} was approved.",
    m03ScheduleNotify_request_approved_withdraw:
      "Your withdrawal request for {className} was approved.",
    m03ScheduleNotify_request_rejected_pause:
      "Your break request for {className} was not accepted.",
    m03ScheduleNotify_request_rejected_return:
      "Your return request for {className} was not accepted.",
    m03ScheduleNotify_request_rejected_withdraw:
      "Your withdrawal request for {className} was not accepted.",
    m03ScheduleNotify_seat_released:
      "A seat opened in {className} and people are waiting.",
    m03ScheduleNotify_pause_long:
      "A student in {className} has been on a break for {count} days.",
    m03SchedulePeriodMorning: "Morning",
    m03SchedulePeriodAfternoon: "Afternoon",
    m03SchedulePeriodEvening: "Evening",
    m03ScheduleView: "View",
    m03ScheduleViewWeek: "Week",
    m03ScheduleViewMonth: "Month",
    m03SchedulePrevMonth: "Previous month",
    m03ScheduleNextMonth: "Next month",
    m03ScheduleThisMonth: "This month",
    m03ScheduleLastMonthLabel: "Last month",
    m03ScheduleNextMonthLabel: "Next month",
    m03ScheduleMonthsAhead: "In {count} months",
    m03ScheduleMonthsAgo: "{count} months ago",
    m03ScheduleMonthEmpty: "No lessons this month",
    m03ScheduleMonthSummary:
      "{count, plural, =0 {No lessons} one {# lesson} other {# lessons}} · {hours} hours this month",
    m03ScheduleDayEmpty: "No lessons on this day",
    m03ScheduleDayLessons:
      "{count, plural, =0 {No lessons} one {# lesson} other {# lessons}}",
    m03ScheduleMore: "+{count} more",
    m03ScheduleLegend: "Legend",
    m03ScheduleLegendOnline: "Online",
    m03ScheduleLegendInPerson: "In person",
    m03ScheduleLegendMakeup: "Make-up",
    m03ScheduleLegendCancelled: "Cancelled",
    m03ScheduleLegendHoliday: "Holiday",
    m03ScheduleLegendDraft: "Draft (unpublished)",
    m03ScheduleLive: "Live",
    m03ScheduleLiveNow: "Happening now",
    m03ScheduleNextLesson: "Next lesson",
    m03ScheduleEndsIn: "Ends {time}",
    m03ScheduleCourse: "Course",
    m03ScheduleClass: "Class",
    m03ScheduleAllCourses: "All courses",
    m03ScheduleStatus: "Status",
    m03ScheduleAllStatuses: "All statuses",
    m03ScheduleClearFilters: "Clear filters",
    m03ScheduleWeekSummary:
      "{count, plural, =0 {No lessons} one {# lesson} other {# lessons}} · {hours} hours this week",
    m03ScheduleNoMatch: "No lessons match the filters",
    m03ScheduleNoMatchHint: "Try another course, class or status.",
    m03ScheduleJoinOpensAt:
      "The join button opens {minutes} minutes before class.",
    m03ScheduleRepeat: "Repeat",
    m03ScheduleEveryWeeks:
      "{count, plural, =1 {Every week} other {Every # weeks}}",
    m03SchedulePastStart:
      "The start date is in the past. Lessons before today will be recorded as already held — please enter a reason.",
    m03SchedulePastWarning:
      "{count, plural, =1 {1 lesson is} other {# lessons are}} in the past. Enter a reason to create them.",
    m03SchedulePastReasonPlaceholder: "e.g. backfilling lessons already taught",
    m03ScheduleNeedRule: "Pick weekdays, a start date and a time to preview.",
    m03ScheduleNeedPreview:
      "Click Preview to check each lesson before creating.",
    m03ScheduleNeedPastReason:
      "Enter a reason for {count} past lessons to create the schedule.",
    m03ScheduleNeedDst: "Choose how to handle {count} lessons affected by DST.",
    m03ScheduleSkipHolidays: "Skip holidays (system and yours)",
    m03SchedulePreview: "Preview",
    m03SchedulePreviewCount:
      "{count, plural, one {# lesson will be created} other {# lessons will be created}}",
    m03ScheduleViewerTime: "Your time: {time}",
    m03ScheduleBatchExceeded:
      "You can create at most {max} lessons at once. Shorten the period.",
    m03ScheduleClassExceeded: "The class would exceed {max} lessons.",
    m03ScheduleHorizonExceeded:
      "The schedule goes too far ahead. Choose an earlier end date.",
    m03ScheduleConflictsStayDraft:
      "{count, plural, one {# overlapping lesson will stay as a draft.} other {# overlapping lessons will stay as drafts.}}",
    m03ScheduleFlagHoliday: "Holiday — skipped",
    m03ScheduleFlagDstSkipped: "Skipped for clock change",
    m03ScheduleFlagDst: "Clock change — choose how to handle",
    m03ScheduleFlagConflict: "Overlaps class {code}",
    m03ScheduleFlagDraftConflict: "Overlaps a draft of class {code}",
    m03ScheduleFlagGap: "Close to another lesson",
    m03ScheduleFlagStudents:
      "{count, plural, one {# student has another class} other {# students have another class}}",
    m03ScheduleFlagPast: "In the past",
    m03ScheduleDstChoice: "Clock change handling",
    m03ScheduleDst_SHIFT_FORWARD: "Move to the next valid time",
    m03ScheduleDst_SKIP: "Skip this lesson",
    m03ScheduleDst_EARLIER: "First occurrence",
    m03ScheduleDst_LATER: "Second occurrence",
    m03SchedulePastReason: "Reason for lessons in the past",
    m03ScheduleCreateDrafts: "Create drafts",
    m03ScheduleCreateAndPublish: "Create and publish",
    m03ScheduleCreated:
      "Created {created} lessons ({published} published, {drafts} drafts).",
    m03ScheduleAddLesson: "Add lesson",
    m03ScheduleAddLessonHint:
      "An extra lesson outside the weekly schedule. It stays a draft until published.",
    m03ScheduleAddMakeup: "Make-up for {code}",
    m03ScheduleEditLesson: "Edit lesson {code}",
    m03ScheduleLessonLinkHint:
      "Applies only to lessons in the chosen scope; the class default stays the same. Students of published lessons are told when the link changes.",
    m03ScheduleEditHint:
      "You will see the affected lessons before saving. Lesson codes stay the same.",
    m03ScheduleScope: "Apply to",
    m03ScheduleScopeThis: "This lesson only",
    m03ScheduleScopeFollowing: "This and following lessons",
    m03ScheduleScopeAll: "All upcoming lessons in the series",
    m03ScheduleDate: "Date",
    m03ScheduleTitle: "Lesson title",
    m03ScheduleImpact:
      "{count} lessons will change; {skipped} individually edited lessons skipped; {absences} related absence notices.",
    m03ScheduleReviewChanges: "Review impact",
    m03ScheduleSave: "Save",
    m03ScheduleLessonCreated: "Lesson added.",
    m03ScheduleLessonSaved: "Changes saved.",
    m03ScheduleSaveAndPlan: "Save and create schedule",
    m03SchedulePlanCreated:
      "{count, plural, one {Created # draft lesson from the planned schedule.} other {Created # draft lessons from the planned schedule.}}",
    m03SchedulePlanNeedsReview:
      "The class was created. Please review the schedule before lessons are created.",
    m03ScheduleTeacherHint:
      "All lessons across your classes by week or month. Click a lesson to view, edit, mark as taught or cancel it.",
    m03ScheduleWeekOf: "Week {from} – {to}",
    m03SchedulePrevWeek: "Previous week",
    m03ScheduleNextWeek: "Next week",
    m03ScheduleThisWeek: "This week",
    m03ScheduleFilterClass: "Filter by class",
    m03ScheduleAllClasses: "All classes",
    m03ScheduleWeekEmpty: "No lessons this week",
    m03ScheduleWeekEmptyHint:
      "Switch to another week or create a schedule in a class.",
    m03ScheduleOpenRoom: "Open room",
    m03ScheduleHolidays: "Holidays",
    m03ScheduleHolidaysHint:
      "Holidays are skipped when creating weekly schedules and marked on the calendar; existing lessons are not cancelled. System holidays are set by administrators.",
    m03ScheduleHolidaysEmpty: "No holidays in this year.",
    m03ScheduleHolidaySystem: "System",
    m03ScheduleHolidayName: "Holiday name",
    m03ScheduleHolidayAdd: "Add",
    m03ScheduleHolidayAdded: "Holiday added.",
    m03ScheduleHolidayDelete: "Delete holiday {name}",
    m03ScheduleYear: "Year",
    m03ScheduleHolidayTag: "Holiday: {name}",
    m03ScheduleOnHoliday: "On a holiday",
    m03ScheduleOnHolidayTitle: "Holiday: {name}",
    m03ScheduleHolidayLessons:
      "{count, plural, one {# scheduled lesson falls on a holiday. Lessons are not cancelled automatically — cancel or move it if the class is off.} other {# scheduled lessons fall on a holiday. Lessons are not cancelled automatically — cancel or move them if the class is off.}}",
    m03ScheduleLessonOnHoliday:
      "This date is a holiday ({name}). You can still save if the class meets.",
    m03ScheduleHolidaysAdminTitle: "System holidays",
    m03ScheduleHolidaysAdminHint:
      "Apply to every workspace: skipped when creating weekly schedules and marked on teachers' calendars. Existing lessons are not cancelled.",
    m03ScheduleStudentTitle: "Class schedule",
    m03ScheduleStudentHint:
      "Your lessons by week or month. The Join button opens a few minutes before class.",
    m03ScheduleStudentEmpty: "No lessons yet",
    m03ScheduleStudentEmptyHint:
      "Lessons will appear here once your teacher publishes the schedule.",
    m03ScheduleStudentConflict: "Overlaps another class",
    m03ScheduleJoin: "Join class",
    m03ScheduleDownloadIcs: "Download calendar (.ics)",
    m03ScheduleLobbyTitle: "Join class",
    m03ScheduleLobbyAllowed: "The class is open. Select Join class to enter.",
    m03ScheduleLobbyNotOpen:
      "The class is not open yet. You can join from {opensAt}.",
    m03ScheduleLobbyClosed: "This lesson has ended.",
    m03ScheduleLobbyNoLink:
      "Your teacher has not added a meeting link yet. Please contact your teacher.",
    m03ScheduleLobbyInPerson: "This lesson is in person at: {location}",
    m03ScheduleLobbyLessonInactive: "This lesson is no longer taking place.",
    m03ScheduleLobbyMembershipInactive:
      "You are not currently taking part in this class, so you cannot join.",
    m03ScheduleLobbyClassInactive: "This class is not active.",
    m03ScheduleLobbyAccountInactive: "Your account is not active.",
    m03ScheduleBackToSchedule: "Back to schedule",
    m03CompletionWarn_lessonsToCancel:
      "{count, plural, one {# upcoming published lesson will be cancelled and students notified.} other {# upcoming published lessons will be cancelled and students notified.}}",
    m03CompletionWarn_draftsToRemove:
      "{count, plural, one {# upcoming draft lesson will be deleted.} other {# upcoming draft lessons will be deleted.}}",
    m03CompletionWarn_lessonsWithoutAttendance:
      "{count, plural, one {# past lesson has no attendance yet.} other {# past lessons have no attendance yet.}}",
    m03CompletionWarn_lessonsNotCompleted:
      "{count, plural, one {# past lesson is not marked as taught.} other {# past lessons are not marked as taught.}}",
    m03CompletionWarn_programReleasesToCancel:
      "{count, plural, one {# scheduled content release will be cancelled; content already open stays open.} other {# scheduled content releases will be cancelled; content already open stays open.}}",
    m03ScheduleProgramDueNow:
      "{count, plural, one {# scheduled content release becomes due right away with the new time, and students will see it.} other {# scheduled content releases become due right away with the new time, and students will see them.}} To keep it closed, cancel the schedule in the Program tab first.",
    m03ScheduleNote: "Private note",
    m03ScheduleNoteHint:
      "Only teachers of this class can see it. Students cannot.",
    m03ScheduleNotePlaceholder: "E.g. revise unit 3, bring printed handouts…",
    m03ScheduleNoteSave: "Save note",
    m03ScheduleNoteSaved: "Note saved",
    m03ScheduleNoteStale:
      "The note was changed elsewhere. The latest version has been loaded.",
    m03ScheduleNoteCount: "{count}/{max} characters",
  },
  "zh-CN": {
    m03ScheduleLessons: "课次",
    m03ScheduleTimezoneNote: "时间按班级时区显示：{timezone}",
    m03ScheduleStatScheduled: "已排课",
    m03ScheduleStatCompleted: "已上课",
    m03ScheduleStatCancelled: "已取消",
    m03ScheduleStatMakeup: "补课",
    m03ScheduleStatDrafts: "草稿",
    m03ScheduleOverdue:
      "{count, plural, other {有 # 节课已结束但尚未标记为已上课。}}",
    m03ScheduleFilter: "筛选课次",
    m03ScheduleFilterUpcoming: "即将开始",
    m03ScheduleFilterPast: "已结束",
    m03ScheduleFilterAll: "全部",
    m03ScheduleEmpty: "暂无课次",
    m03ScheduleEmptyHint: "按周创建重复课表或逐节添加。新课次在发布前为草稿。",
    m03ScheduleEmptyRead: "该班级在此时间段内没有课次。",
    m03ScheduleUntitled: "课次",
    m03ScheduleOnline: "线上",
    m03ScheduleNoLink: "线上 · 尚无链接",
    m03ScheduleInPerson: "线下",
    m03ScheduleKindMakeup: "补课",
    m03ScheduleKindExtra: "加课",
    m03ScheduleActionsFor: "课次 {code} 的操作",
    m03SchedulePublish: "发布",
    m03SchedulePublishDrafts: "{count, plural, other {发布 # 节草稿}}",
    m03SchedulePublishedAll: "草稿已发布。",
    m03ScheduleEdit: "编辑课次",
    m03ScheduleCopyLink: "复制会议链接",
    m03ScheduleLinkCopied: "已复制会议链接。",
    m03ScheduleMarkDone: "标记为已上课",
    m03ScheduleMarkDoneEarly: "标记为已上课（提前）",
    m03ScheduleReopen: "重新打开课次",
    m03ScheduleMakeup: "安排补课",
    m03ScheduleRestore: "恢复课次",
    m03ScheduleHideLesson: "从课表隐藏",
    m03ScheduleShowLesson: "重新显示在课表中",
    m03ScheduleLessonHidden: "已从课表隐藏",
    m03ScheduleLessonShown: "已重新显示在课表中",
    m03ScheduleFilterHidden: "已隐藏",
    m03ScheduleNoHiddenLessons: "没有已隐藏的课次",
    m03ScheduleCancel: "取消课次",
    m03ScheduleDeleteDraft: "删除草稿",
    m03ScheduleDraftDeleted: "已删除草稿课次。",
    m03ScheduleSelect: "批量选择",
    m03ScheduleSelectHint: "选择草稿课次，一次发布或删除。",
    m03ScheduleSelectLesson: "选择课次 {code}",
    m03ScheduleSelectedCount:
      "{count, plural, =0 {尚未选择课次} other {已选择 # 节草稿}}",
    m03ScheduleSelectAll: "{count, plural, other {全选 # 节草稿}}",
    m03ScheduleSelectNone: "清除选择",
    m03ScheduleSelectDone: "完成",
    m03SchedulePublishSelected: "{count, plural, other {发布 # 节}}",
    m03ScheduleDeleteSelected: "{count, plural, other {删除 # 节}}",
    m03ScheduleDeleteDraftsTitle: "{count, plural, other {删除 # 节草稿？}}",
    m03ScheduleDeleteDraftsHint:
      "草稿课次尚未发布，学员看不到。删除后无法恢复，课次编号也不会再使用。已有评语、资料、作业或补课的课次会被保留。",
    m03ScheduleDraftsDeleted: "{count, plural, other {已删除 # 节草稿。}}",
    m03ScheduleDraftsKept:
      "{count, plural, other {保留了 # 节有关联数据的课次：{codes}}}",
    m03ScheduleCancelLesson: "取消课次 {code}",
    m03ScheduleCancelHint: "学员会收到取消通知。之后可以安排补课或恢复。",
    m03ScheduleCompleteLesson: "完成课次 {code}",
    m03ScheduleNoAttendance: "本课次尚未点名",
    m03ScheduleAttendanceMissing: "还有 {count} 名学员未点名",
    m03ScheduleNoAttendanceHint: "仍可先结束课次，稍后再补点名。",
    m03ScheduleCompleteAnyway: "仍然结束",
    m03ScheduleCheckingAttendance: "正在检查考勤…",
    m03ScheduleAttendanceUnknown: "无法确认本课次是否已点名。",
    m03ScheduleCompleteHint: "将课次标记为已上课。课次尚未结束时需填写原因。",
    m03ScheduleReopenLesson: "重新打开课次 {code}",
    m03ScheduleReopenHint: "将课次恢复为已排课以更正错误。原因会记入历史。",
    m03ScheduleReason: "原因",
    m03ScheduleOptional: "可选",
    m03ScheduleCreateRecurrence: "创建每周课表",
    m03ScheduleCreateRecurrenceHint:
      "选择星期和时间，预览每节课后再创建。节假日会被跳过，且不计入课次数。",
    m03ScheduleStartDate: "开始日期",
    m03ScheduleWeekdays: "上课日",
    m03ScheduleStartTime: "开始时间",
    m03ScheduleDuration: "时长（分钟）",
    m03ScheduleIntervalWeeks: "每隔（周）",
    m03ScheduleEnds: "结束方式",
    m03ScheduleEndCount: "按课次数",
    m03ScheduleEndUntil: "按日期",
    m03ScheduleNextWeekLabel: "下周",
    m03ScheduleLastWeek: "上周",
    m03ScheduleWeeksAhead: "{count} 周后",
    m03ScheduleWeeksAgo: "{count} 周前",
    m03ScheduleJumpTo: "选择日期跳转",
    m03ScheduleToday: "今天",
    m03ScheduleNotify_lessons_published: "{className} 发布了 {count} 节新课。",
    m03ScheduleNotify_lesson_rescheduled:
      "{className} 调整了 {count} 节课的时间，最近一节：{time}。",
    m03ScheduleNotify_lesson_cancelled: "{className} 在 {time} 的课已取消。",
    m03ScheduleNotify_lesson_restored:
      "{className} 在 {time} 的课已恢复，按原时间上课。",
    m03ScheduleNotify_lesson_reminder:
      "上课提醒：{className} 将于 {time} 上课。",
    m03ScheduleNotify_lesson_starting_soon: "{className} 即将于 {time} 开始。",
    m03ScheduleNotify_lesson_link_missing:
      "{className} 在 {time} 的课尚未设置线上链接。",
    m03ScheduleNotify_lesson_location_missing:
      "{className} 在 {time} 的课尚未设置上课地点。",
    m03ScheduleNotify_membership_paused: "您已暂停 {className} 的课程。",
    m03ScheduleNotify_membership_returned: "您已恢复 {className} 的课程。",
    m03ScheduleNotify_membership_withdrawn: "您已退出 {className}。",
    m03ScheduleNotify_request_submitted_pause:
      "{className} 有学员申请暂停上课。",
    m03ScheduleNotify_request_submitted_return: "{className} 有学员申请复课。",
    m03ScheduleNotify_request_submitted_withdraw:
      "{className} 有学员申请退课。",
    m03ScheduleNotify_request_approved_pause:
      "您在 {className} 的暂停申请已通过。",
    m03ScheduleNotify_request_approved_return:
      "您在 {className} 的复课申请已通过。",
    m03ScheduleNotify_request_approved_withdraw:
      "您在 {className} 的退课申请已通过。",
    m03ScheduleNotify_request_rejected_pause:
      "您在 {className} 的暂停申请未通过。",
    m03ScheduleNotify_request_rejected_return:
      "您在 {className} 的复课申请未通过。",
    m03ScheduleNotify_request_rejected_withdraw:
      "您在 {className} 的退课申请未通过。",
    m03ScheduleNotify_seat_released: "{className} 有空位，且有学员在候补。",
    m03ScheduleNotify_pause_long: "{className} 有学员已暂停 {count} 天。",
    m03SchedulePeriodMorning: "上午",
    m03SchedulePeriodAfternoon: "下午",
    m03SchedulePeriodEvening: "晚上",
    m03ScheduleView: "视图",
    m03ScheduleViewWeek: "周",
    m03ScheduleViewMonth: "月",
    m03SchedulePrevMonth: "上个月",
    m03ScheduleNextMonth: "下个月",
    m03ScheduleThisMonth: "本月",
    m03ScheduleLastMonthLabel: "上个月",
    m03ScheduleNextMonthLabel: "下个月",
    m03ScheduleMonthsAhead: "{count} 个月后",
    m03ScheduleMonthsAgo: "{count} 个月前",
    m03ScheduleMonthEmpty: "本月没有课次",
    m03ScheduleMonthSummary:
      "{count, plural, =0 {没有课次} other {# 节课}} · 本月 {hours} 小时",
    m03ScheduleDayEmpty: "当天没有课次",
    m03ScheduleDayLessons: "{count, plural, =0 {没有课次} other {# 节课}}",
    m03ScheduleMore: "另 {count} 节",
    m03ScheduleLegend: "图例",
    m03ScheduleLegendOnline: "线上课",
    m03ScheduleLegendInPerson: "线下课",
    m03ScheduleLegendMakeup: "补课",
    m03ScheduleLegendCancelled: "已取消",
    m03ScheduleLegendHoliday: "休息日",
    m03ScheduleLegendDraft: "草稿（未发布）",
    m03ScheduleLive: "进行中",
    m03ScheduleLiveNow: "正在上课",
    m03ScheduleNextLesson: "下一节课",
    m03ScheduleEndsIn: "{time}结束",
    m03ScheduleCourse: "课程",
    m03ScheduleClass: "班级",
    m03ScheduleAllCourses: "全部课程",
    m03ScheduleStatus: "状态",
    m03ScheduleAllStatuses: "全部状态",
    m03ScheduleClearFilters: "清除筛选",
    m03ScheduleWeekSummary:
      "{count, plural, =0 {没有课次} other {# 节课}} · 本周 {hours} 小时",
    m03ScheduleNoMatch: "没有符合筛选条件的课次",
    m03ScheduleNoMatchHint: "试试其他课程、班级或状态。",
    m03ScheduleJoinOpensAt: "上课前 {minutes} 分钟开放进入按钮。",
    m03ScheduleRepeat: "重复",
    m03ScheduleEveryWeeks: "{count, plural, =1 {每周} other {每 # 周一次}}",
    m03SchedulePastStart:
      "开始日期已过。今天之前的课次将记录为已存在的课次，请填写原因。",
    m03SchedulePastWarning: "有 {count} 节课在过去。请填写原因以创建这些课次。",
    m03SchedulePastReasonPlaceholder: "例如：补录已上过的课",
    m03ScheduleNeedRule: "请选择上课星期、开始日期和时间后预览。",
    m03ScheduleNeedPreview: "点击预览，逐节检查后再创建。",
    m03ScheduleNeedPastReason: "请为 {count} 节过去的课次填写原因后再创建。",
    m03ScheduleNeedDst: "请为 {count} 节受夏令时影响的课次选择处理方式。",
    m03ScheduleSkipHolidays: "跳过节假日（系统和您设置的）",
    m03SchedulePreview: "预览",
    m03SchedulePreviewCount: "{count, plural, other {将创建 # 节课}}",
    m03ScheduleViewerTime: "您的时间：{time}",
    m03ScheduleBatchExceeded: "每次最多创建 {max} 节课，请缩短时间范围。",
    m03ScheduleClassExceeded: "班级课次将超过 {max} 节的上限。",
    m03ScheduleHorizonExceeded: "课表排得过远，请选择更早的结束日期。",
    m03ScheduleConflictsStayDraft:
      "{count, plural, other {# 节时间冲突的课将保留为草稿。}}",
    m03ScheduleFlagHoliday: "节假日 — 跳过",
    m03ScheduleFlagDstSkipped: "因时制变更跳过",
    m03ScheduleFlagDst: "夏令时变更 — 需选择处理方式",
    m03ScheduleFlagConflict: "与班级 {code} 冲突",
    m03ScheduleFlagDraftConflict: "与班级 {code} 的草稿冲突",
    m03ScheduleFlagGap: "与其他课次间隔过近",
    m03ScheduleFlagStudents: "{count, plural, other {# 名学员与其他班级冲突}}",
    m03ScheduleFlagPast: "已过去",
    m03ScheduleDstChoice: "时制变更处理方式",
    m03ScheduleDst_SHIFT_FORWARD: "顺延到下一个有效时间",
    m03ScheduleDst_SKIP: "跳过本节",
    m03ScheduleDst_EARLIER: "第一次出现",
    m03ScheduleDst_LATER: "第二次出现",
    m03SchedulePastReason: "创建过去课次的原因",
    m03ScheduleCreateDrafts: "创建草稿",
    m03ScheduleCreateAndPublish: "创建并发布",
    m03ScheduleCreated:
      "已创建 {created} 节课（{published} 节已发布，{drafts} 节草稿）。",
    m03ScheduleAddLesson: "添加课次",
    m03ScheduleAddLessonHint: "每周课表以外的加课。发布前为草稿。",
    m03ScheduleAddMakeup: "{code} 的补课",
    m03ScheduleEditLesson: "编辑课次 {code}",
    m03ScheduleLessonLinkHint:
      "仅适用于所选范围内的课次，不更改班级默认设置。已发布的课次在链接变更时会通知学员。",
    m03ScheduleEditHint: "保存前会显示受影响的课次。课次编号保持不变。",
    m03ScheduleScope: "应用范围",
    m03ScheduleScopeThis: "仅本节",
    m03ScheduleScopeFollowing: "本节及之后的课次",
    m03ScheduleScopeAll: "该系列所有未来课次",
    m03ScheduleDate: "日期",
    m03ScheduleTitle: "课次标题",
    m03ScheduleImpact:
      "将修改 {count} 节课；跳过 {skipped} 节单独修改过的课；涉及 {absences} 条请假。",
    m03ScheduleReviewChanges: "查看影响",
    m03ScheduleSave: "保存",
    m03ScheduleLessonCreated: "已添加课次。",
    m03ScheduleLessonSaved: "已保存更改。",
    m03ScheduleSaveAndPlan: "保存并创建课表",
    m03SchedulePlanCreated:
      "{count, plural, other {已按计划课表创建 # 节草稿课。}}",
    m03SchedulePlanNeedsReview: "班级已创建。请先检查课表再创建课次。",
    m03ScheduleTeacherHint:
      "按周或按月查看所有班级的课次。点击课次可查看详情、修改、标记已上或取消。",
    m03ScheduleWeekOf: "{from} – {to} 周",
    m03SchedulePrevWeek: "上一周",
    m03ScheduleNextWeek: "下一周",
    m03ScheduleThisWeek: "本周",
    m03ScheduleFilterClass: "按班级筛选",
    m03ScheduleAllClasses: "全部班级",
    m03ScheduleWeekEmpty: "本周没有课次",
    m03ScheduleWeekEmptyHint: "切换到其他周，或在班级中创建课表。",
    m03ScheduleOpenRoom: "打开教室",
    m03ScheduleHolidays: "节假日",
    m03ScheduleHolidaysHint:
      "创建每周课表时会跳过节假日，并在课表上标注；已有课程不会自动取消。系统节假日由管理员设置。",
    m03ScheduleHolidaysEmpty: "该年度暂无节假日。",
    m03ScheduleHolidaySystem: "系统",
    m03ScheduleHolidayName: "节假日名称",
    m03ScheduleHolidayAdd: "添加",
    m03ScheduleHolidayAdded: "已添加节假日。",
    m03ScheduleHolidayDelete: "删除节假日 {name}",
    m03ScheduleYear: "年份",
    m03ScheduleHolidayTag: "休：{name}",
    m03ScheduleOnHoliday: "逢节假日",
    m03ScheduleOnHolidayTitle: "节假日：{name}",
    m03ScheduleHolidayLessons:
      "{count, plural, other {有 # 节已排课程落在节假日。课程不会自动取消——如班级放假，请取消或调整。}}",
    m03ScheduleLessonOnHoliday:
      "该日期是节假日（{name}）。如班级照常上课，仍可保存。",
    m03ScheduleHolidaysAdminTitle: "系统节假日",
    m03ScheduleHolidaysAdminHint:
      "适用于所有工作区：创建每周课表时跳过，并在教师课表上标注。不会自动取消已有课程。",
    m03ScheduleStudentTitle: "班级课表",
    m03ScheduleStudentHint:
      "按周或按月查看您的课次。“进入课堂”按钮会在上课前几分钟开放。",
    m03ScheduleStudentEmpty: "暂无课次",
    m03ScheduleStudentEmptyHint: "老师发布课表后，课次会显示在这里。",
    m03ScheduleStudentConflict: "与其他班级时间冲突",
    m03ScheduleJoin: "进入课堂",
    m03ScheduleDownloadIcs: "下载日历（.ics）",
    m03ScheduleLobbyTitle: "进入课堂",
    m03ScheduleLobbyAllowed: "课堂已开放，点击“进入课堂”即可参加。",
    m03ScheduleLobbyNotOpen: "课堂尚未开放。您可以从 {opensAt} 起进入。",
    m03ScheduleLobbyClosed: "本节课已结束。",
    m03ScheduleLobbyNoLink: "老师尚未添加会议链接，请联系老师。",
    m03ScheduleLobbyInPerson: "本节课为线下上课，地点：{location}",
    m03ScheduleLobbyLessonInactive: "本节课已不再进行。",
    m03ScheduleLobbyMembershipInactive: "您目前未参加该班级，无法进入课堂。",
    m03ScheduleLobbyClassInactive: "该班级当前未开课。",
    m03ScheduleLobbyAccountInactive: "您的账号当前不可用。",
    m03ScheduleBackToSchedule: "返回课表",
    m03CompletionWarn_lessonsToCancel:
      "{count, plural, other {# 节已发布的后续课次将被取消，并通知学员。}}",
    m03CompletionWarn_draftsToRemove:
      "{count, plural, other {# 节后续草稿课次将被删除。}}",
    m03CompletionWarn_lessonsWithoutAttendance:
      "{count, plural, other {# 节已上过的课次尚未点名。}}",
    m03CompletionWarn_lessonsNotCompleted:
      "{count, plural, other {# 节已过去的课次尚未标记为已上课。}}",
    m03CompletionWarn_programReleasesToCancel:
      "{count, plural, other {# 个待执行的内容发布计划将被取消；已开放的内容保持不变。}}",
    m03ScheduleProgramDueNow:
      "{count, plural, other {按新时间，# 个内容发布计划将立即到期，学员即可查看。如暂不开放，请先在“课程计划”中取消计划。}}",
    m03ScheduleNote: "私人备注",
    m03ScheduleNoteHint: "仅本班老师可见，学员看不到。",
    m03ScheduleNotePlaceholder: "例如：复习第 3 课，带打印资料…",
    m03ScheduleNoteSave: "保存备注",
    m03ScheduleNoteSaved: "备注已保存",
    m03ScheduleNoteStale: "备注已在其他地方被修改，已载入最新版本。",
    m03ScheduleNoteCount: "{count}/{max} 个字符",
  },
} as const;
