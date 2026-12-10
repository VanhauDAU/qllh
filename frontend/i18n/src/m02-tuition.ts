/**
 * Chuỗi M02 — Học phí (Q15): cách học viên đóng phí, chính sách thu, lựa chọn
 * của từng học viên. Khóa bắt đầu bằng `m02Tuition`; đủ vi/en/zh-CN.
 */
export const m02Tuition = {
  vi: {
    m02TuitionUnitQuestion: "Cách học viên đóng phí",
    m02TuitionUnit_COURSE: "Trọn khóa",
    m02TuitionUnit_SESSION: "Theo buổi",
    m02TuitionUnit_HOUR: "Theo giờ",
    m02TuitionUnit_WEEK: "Theo tuần",
    m02TuitionUnit_MONTH: "Theo tháng",
    m02TuitionAmount_COURSE: "Học phí trọn khóa",
    m02TuitionAmount_SESSION: "Học phí mỗi buổi",
    m02TuitionAmount_HOUR: "Học phí mỗi giờ",
    m02TuitionAmount_WEEK: "Học phí mỗi tuần",
    m02TuitionAmount_MONTH: "Học phí mỗi tháng",
    m02TuitionAmountHint_COURSE:
      "Thu một lần hoặc chia theo tháng khi ghi danh.",
    m02TuitionAmountHint_SESSION: "Tính tiền cho từng buổi học viên có mặt.",
    m02TuitionAmountHint_HOUR:
      "Mỗi buổi có mặt tính theo số giờ học của buổi đó.",
    m02TuitionAmountHint_WEEK: "Một mức phí cố định mỗi tuần.",
    m02TuitionAmountHint_MONTH: "Một mức phí cố định mỗi tháng.",
    m02TuitionSuffix_COURSE: "₫",
    m02TuitionSuffix_SESSION: "₫/buổi",
    m02TuitionSuffix_HOUR: "₫/giờ",
    m02TuitionSuffix_WEEK: "₫/tuần",
    m02TuitionSuffix_MONTH: "₫/tháng",
    m02TuitionSuffixSessions: "buổi",
    m02TuitionSuffixDays: "ngày",
    m02TuitionFreeHint: "Để 0 nếu lớp miễn phí.",
    m02TuitionEstimateSessions: "Dự kiến {count} buổi ≈ {total} cả khóa.",
    m02TuitionEstimatePerSession: "Tương đương khoảng {fee} mỗi buổi.",

    m02TuitionInstallmentTitle: "Lịch đóng tiền khi trả góp",
    m02TuitionInstallmentHint:
      "Áp dụng cho học viên chọn trả góp khi ghi danh.",
    m02TuitionInstallment_MONTHLY: "Mỗi tháng một đợt",
    m02TuitionInstallment_BY_LESSON: "Theo buổi học",
    m02TuitionInstallmentModeHint_MONTHLY:
      "Chia đều theo số tháng học, hạn đóng vào đầu mỗi tháng.",
    m02TuitionInstallmentModeHint_BY_LESSON:
      "Hạn đóng là ngày học của buổi đã chọn. Lớp nghỉ buổi nào, hạn tự dời theo.",
    m02TuitionInstallmentMonthlyNote:
      "Số đợt chọn khi ghi danh. Đợt đầu đến hạn ở buổi học đầu tiên, các đợt sau vào ngày 1 mỗi tháng.",
    m02TuitionInstallmentByLessonNote:
      "Đợt 1 luôn đến hạn ở buổi 1. Các đợt sau nhập số thứ tự buổi, tăng dần.",
    m02TuitionInstallmentNo: "Đợt {index}",
    m02TuitionInstallmentLessonLabel: "Buổi đến hạn của đợt {index}",
    m02TuitionInstallmentLessonSuffix: "buổi thứ",
    m02TuitionAddInstallment: "Thêm đợt",
    m02TuitionRemoveInstallment: "Xóa đợt {index}",
    m02TuitionInstallmentEach: "{count} đợt · khoảng {fee} mỗi đợt",
    m02TuitionInstallmentByLessonValue: "{count} đợt, theo buổi {lessons}",

    m02TuitionTimingQuestion: "Khi nào thu tiền?",
    m02TuitionTiming_POSTPAID: "Học trước, đóng sau",
    m02TuitionTiming_PREPAID: "Đóng trước",
    m02TuitionTimingHint_SESSION_POSTPAID:
      "Cộng các buổi đã học, gửi hóa đơn sau mỗi đợt, cuối tháng hoặc cộng dồn đến khi đóng.",
    m02TuitionTimingHint_SESSION_PREPAID:
      "Mua gói nhiều buổi, học tới đâu trừ tới đó.",
    m02TuitionTimingHint_WEEK_POSTPAID:
      "Hóa đơn mỗi tuần có từ thứ Hai, hạn đóng sau khi hết tuần.",
    m02TuitionTimingHint_WEEK_PREPAID:
      "Gửi hóa đơn trước mỗi tuần, hạn thứ Hai.",
    m02TuitionTimingHint_MONTH_POSTPAID:
      "Hóa đơn mỗi tháng có từ đầu tháng, hạn đóng sau khi hết tháng.",
    m02TuitionTimingHint_MONTH_PREPAID:
      "Gửi hóa đơn trước mỗi tháng, hạn ngày đầu kỳ.",

    m02TuitionCycleQuestion: "Học viên đóng sau nhận hóa đơn khi nào?",
    m02TuitionCycleShort: "Gửi hóa đơn",
    m02TuitionCycle_EVERY_N_SESSIONS: "Sau mỗi đợt",
    m02TuitionCycle_END_OF_MONTH: "Cuối tháng",
    m02TuitionCycle_UNTIL_PAID: "Cộng dồn đến khi đóng",
    m02TuitionCycleHint_EVERY_N_SESSIONS:
      "Cả lớp chốt học phí sau mỗi N buổi, gửi một bảng học phí đợt.",
    m02TuitionCycleHint_END_OF_MONTH:
      "Cộng các buổi đã học từ ngày 1 đến cuối tháng, gửi một hóa đơn.",
    m02TuitionCycleHint_UNTIL_PAID:
      "Các buổi đã học cộng vào một hóa đơn, đóng lúc nào cũng được. Đóng xong thì mở hóa đơn mới.",
    m02TuitionCycleSessions: "Đóng sau mỗi",
    m02TuitionCycleSessionsHint: "Dùng cho học viên đóng sau trong lớp này.",
    m02TuitionCycleEvery: "Sau mỗi {count} buổi",
    m02TuitionPostpaidSection: "Cách thu học viên đóng sau",

    m02TuitionPackagesRequired: "Các gói đóng trước",
    m02TuitionPackagesRequiredHint:
      "Học viên chọn một gói khi ghi danh. Gói đầu tiên là mặc định.",
    m02TuitionPackagesOptional: "Gói đóng trước (tùy chọn)",
    m02TuitionPackagesOptionalHint:
      "Để trống nếu học viên chỉ đóng sau. Thêm gói để học viên có thể đóng trước.",
    m02TuitionPackageSessions: "Số buổi",
    m02TuitionPackageDiscount: "Giảm (%)",
    m02TuitionPackageName: "Tên gói",
    m02TuitionPackagePrice: "Giá gói",
    m02TuitionPackageSessionsOf: "Số buổi của gói {number}",
    m02TuitionPackageDiscountOf: "Giảm giá (%) của gói {number}",
    m02TuitionPackageNameOf: "Tên gói {number}",
    m02TuitionPackageDefaultName: "Gói {sessions} buổi",
    m02TuitionAddPackage: "Thêm gói",
    m02TuitionRemovePackage: "Xóa gói {number}",
    m02TuitionDiscountNote: "Giảm tính trên giá mỗi buổi của lớp.",

    m02TuitionAbsenceQuestion: "Buổi vắng có trừ buổi không?",
    m02TuitionAbsenceShort: "Buổi vắng",
    m02TuitionAbsence_NOT_CHARGED: "Không, buổi vắng không tính",
    m02TuitionAbsence_UNEXCUSED_CHARGED: "Chỉ tính buổi vắng không phép",
    m02TuitionAbsence_ALL_CHARGED: "Có, mọi buổi vắng đều tính",
    m02TuitionAbsenceHint:
      "Áp dụng cho cả học viên đóng trước và đóng sau. Buổi lớp hủy không bao giờ bị trừ.",

    m02TuitionRenewChange: "Đổi lúc gửi gói mới",
    m02TuitionRenewAt: "Gửi hóa đơn gói mới khi còn",
    m02TuitionRenewAtHint: "Nhập 0 để chỉ gửi khi hết buổi.",

    m02TuitionPeriodQuestion: "Mỗi tháng học phí tính từ ngày nào?",
    m02TuitionPeriodShort: "Tính tháng học phí",
    m02TuitionPeriod_CLASS_START: "Từ ngày khai giảng",
    m02TuitionPeriod_CALENDAR: "Theo tháng dương lịch",
    m02TuitionPeriod_STUDENT_START: "Từ ngày học viên vào học",
    m02TuitionPeriodHint_CLASS_START:
      "Mỗi kỳ đủ một tháng, bắt đầu từ ngày khai giảng.",
    m02TuitionPeriodHint_CALENDAR:
      "Từ ngày 1 đến cuối tháng. Tháng vào học tính theo số buổi.",
    m02TuitionPeriodHint_STUDENT_START:
      "Mỗi học viên một kỳ riêng, tính từ ngày bạn ấy vào học.",

    m02TuitionDueDaysChange: "Đổi hạn đóng",
    m02TuitionDueDays: "Hạn đóng sau ngày cuối kỳ",
    m02TuitionDueDaysHint:
      "Để trống để dùng mặc định của trung tâm ({days} ngày).",
    m02TuitionDueDaysValue: "{days} ngày sau ngày cuối kỳ",

    m02TuitionExample: "Ví dụ",
    m02TuitionOnlyHeldLessons:
      "Chỉ tính các buổi lớp thực sự học. Buổi nghỉ lễ, buổi bị hủy và buổi trước khi vào học không tính.",
    m02TuitionExampleSessions_END_OF_MONTH:
      "Các buổi có mặt tháng {month} cộng vào một hóa đơn, chốt {end}, hạn {due}.",
    m02TuitionExampleSessions_EVERY_N_SESSIONS:
      "Cứ {count} buổi lớp chốt một bảng học phí đợt, hạn {days} ngày sau buổi chốt.",
    m02TuitionExampleSessions_UNTIL_PAID:
      "Các buổi có mặt cộng dồn vào một hóa đơn đến khi gia đình đóng tiền, hạn {days} ngày sau buổi gần nhất. Đóng xong thì buổi sau mở hóa đơn mới.",
    m02TuitionExampleHours_END_OF_MONTH:
      "Số giờ của các buổi có mặt tháng {month} cộng vào một hóa đơn, chốt {end}, hạn {due}.",
    m02TuitionExampleHours_EVERY_N_SESSIONS:
      "Cứ {count} buổi lớp chốt số giờ đã học vào một bảng học phí đợt, hạn {days} ngày sau buổi chốt.",
    m02TuitionExampleHours_UNTIL_PAID:
      "Số giờ của các buổi có mặt cộng dồn vào một hóa đơn đến khi gia đình đóng tiền, hạn {days} ngày sau buổi gần nhất. Đóng xong thì buổi sau mở hóa đơn mới.",
    m02TuitionExamplePrepaidEnroll: "Ghi danh → hóa đơn gói buổi.",
    m02TuitionExamplePrepaidRenew:
      "Còn {count} buổi thì tự gửi hóa đơn gói mới.",
    m02TuitionExamplePrepaidRenewEmpty: "Hết buổi thì tự gửi hóa đơn gói mới.",
    m02TuitionExampleWeek_POSTPAID:
      "Học tuần {from} đến {to} → hóa đơn gửi thứ Hai {send}, hạn {due}.",
    m02TuitionExampleWeek_PREPAID:
      "Tuần {from} đến {to} → hóa đơn gửi trước, hạn thứ Hai {due}.",
    m02TuitionExampleMonth_POSTPAID:
      "Học {from} đến {to} → hóa đơn gửi {send}, hạn {due}.",
    m02TuitionExampleMonth_PREPAID:
      "Học {from} đến {to} → hóa đơn gửi trước kỳ, hạn {due}.",
    m02TuitionExampleMonthStudent_POSTPAID:
      "Học viên vào học {from}: kỳ {from} đến {to} → hóa đơn gửi {send}, hạn {due}.",
    m02TuitionExampleMonthStudent_PREPAID:
      "Học viên vào học {from}: kỳ {from} đến {to} → hóa đơn gửi trước kỳ, hạn {due}.",

    m02TuitionChoiceLabel: "Cách đóng học phí",
    m02TuitionChoiceHint:
      "Ghi vào lời mời/ghi danh; đổi học phí của lớp sau này không ảnh hưởng.",
    m02TuitionChoiceFor: "Cách đóng học phí của {name}",
    m02TuitionChoice_FULL: "Đóng một lần",
    m02TuitionChoice_INSTALLMENTS: "Trả góp {count} đợt",
    m02TuitionChoice_POSTPAID: "Học trước, đóng sau",
    m02TuitionChoice_PACKAGE: "{name} · {fee}",

    m02TuitionErr_REQUIRED: "Vui lòng nhập ô này.",
    m02TuitionErr_OUT_OF_RANGE: "Nhập số từ {min} đến {max}.",
    m02TuitionErr_INVALID: "Giá trị không hợp lệ.",
    m02TuitionErr_PACKAGE_REQUIRED: "Đóng trước cần ít nhất một gói.",
    m02TuitionErr_TOO_MANY: "Đã đạt số lượng tối đa.",
    m02TuitionErr_LESSON_FIRST: "Đợt 1 phải ở buổi 1.",
    m02TuitionErr_LESSON_ORDER: "Buổi của đợt sau phải lớn hơn đợt trước.",
    m02TuitionErr_TOO_LONG: "Tên quá dài.",
  },
  en: {
    m02TuitionUnitQuestion: "How students pay",
    m02TuitionUnit_COURSE: "Whole course",
    m02TuitionUnit_SESSION: "Per lesson",
    m02TuitionUnit_HOUR: "Per hour",
    m02TuitionUnit_WEEK: "Weekly",
    m02TuitionUnit_MONTH: "Monthly",
    m02TuitionAmount_COURSE: "Course fee",
    m02TuitionAmount_SESSION: "Fee per lesson",
    m02TuitionAmount_HOUR: "Fee per hour",
    m02TuitionAmount_WEEK: "Fee per week",
    m02TuitionAmount_MONTH: "Fee per month",
    m02TuitionAmountHint_COURSE:
      "Paid at once or split by month at enrolment.",
    m02TuitionAmountHint_SESSION: "Charged for each lesson attended.",
    m02TuitionAmountHint_HOUR:
      "Each attended lesson is charged by its length in hours.",
    m02TuitionAmountHint_WEEK: "A fixed fee every week.",
    m02TuitionAmountHint_MONTH: "A fixed fee every month.",
    m02TuitionSuffix_COURSE: "₫",
    m02TuitionSuffix_SESSION: "₫/lesson",
    m02TuitionSuffix_HOUR: "₫/hour",
    m02TuitionSuffix_WEEK: "₫/week",
    m02TuitionSuffix_MONTH: "₫/month",
    m02TuitionSuffixSessions: "lessons",
    m02TuitionSuffixDays: "days",
    m02TuitionFreeHint: "Leave 0 for a free class.",
    m02TuitionEstimateSessions:
      "{count} planned lessons ≈ {total} for the course.",
    m02TuitionEstimatePerSession: "About {fee} per lesson.",

    m02TuitionInstallmentTitle: "Instalment schedule",
    m02TuitionInstallmentHint:
      "Applies to students who choose instalments at enrolment.",
    m02TuitionInstallment_MONTHLY: "One instalment a month",
    m02TuitionInstallment_BY_LESSON: "By lesson",
    m02TuitionInstallmentModeHint_MONTHLY:
      "Split evenly across the months, due at the start of each month.",
    m02TuitionInstallmentModeHint_BY_LESSON:
      "Due on the date of the chosen lesson. If that lesson moves, the due date moves too.",
    m02TuitionInstallmentMonthlyNote:
      "The number of instalments is chosen at enrolment. The first is due at the first lesson, the rest on the 1st of each month.",
    m02TuitionInstallmentByLessonNote:
      "Instalment 1 is always due at lesson 1. Enter increasing lesson numbers for the rest.",
    m02TuitionInstallmentNo: "No. {index}",
    m02TuitionInstallmentLessonLabel: "Due lesson of instalment {index}",
    m02TuitionInstallmentLessonSuffix: "lesson #",
    m02TuitionAddInstallment: "Add instalment",
    m02TuitionRemoveInstallment: "Remove instalment {index}",
    m02TuitionInstallmentEach: "{count} instalments · about {fee} each",
    m02TuitionInstallmentByLessonValue:
      "{count} instalments, at lessons {lessons}",

    m02TuitionTimingQuestion: "When do you collect?",
    m02TuitionTiming_POSTPAID: "Learn first, pay after",
    m02TuitionTiming_PREPAID: "Pay in advance",
    m02TuitionTimingHint_SESSION_POSTPAID:
      "Attended lessons add up; bill after each batch, at month end or whenever the family pays.",
    m02TuitionTimingHint_SESSION_PREPAID:
      "Buy a lesson package; each lesson is deducted.",
    m02TuitionTimingHint_WEEK_POSTPAID:
      "A weekly bill from Monday, due after the week ends.",
    m02TuitionTimingHint_WEEK_PREPAID:
      "Bill sent before each week, due Monday.",
    m02TuitionTimingHint_MONTH_POSTPAID:
      "A monthly bill from the start of the period, due after it ends.",
    m02TuitionTimingHint_MONTH_PREPAID:
      "Bill sent before each month, due on the first day of the period.",

    m02TuitionCycleQuestion: "When do pay-after students get a bill?",
    m02TuitionCycleShort: "Billing",
    m02TuitionCycle_EVERY_N_SESSIONS: "After each batch",
    m02TuitionCycle_END_OF_MONTH: "Month end",
    m02TuitionCycle_UNTIL_PAID: "Running until paid",
    m02TuitionCycleHint_EVERY_N_SESSIONS:
      "The whole class closes a fee sheet every N lessons.",
    m02TuitionCycleHint_END_OF_MONTH:
      "Lessons from the 1st to month end go on one bill.",
    m02TuitionCycleHint_UNTIL_PAID:
      "Lessons add up on one bill, paid any time. A new bill opens once it is paid.",
    m02TuitionCycleSessions: "Bill every",
    m02TuitionCycleSessionsHint: "For pay-after students in this class.",
    m02TuitionCycleEvery: "Every {count} lessons",
    m02TuitionPostpaidSection: "Billing for pay-after students",

    m02TuitionPackagesRequired: "Prepaid packages",
    m02TuitionPackagesRequiredHint:
      "Students pick one package at enrolment. The first one is the default.",
    m02TuitionPackagesOptional: "Prepaid packages (optional)",
    m02TuitionPackagesOptionalHint:
      "Leave empty if students only pay after. Add packages to let them prepay.",
    m02TuitionPackageSessions: "Lessons",
    m02TuitionPackageDiscount: "Discount (%)",
    m02TuitionPackageName: "Package name",
    m02TuitionPackagePrice: "Price",
    m02TuitionPackageSessionsOf: "Lessons in package {number}",
    m02TuitionPackageDiscountOf: "Discount (%) of package {number}",
    m02TuitionPackageNameOf: "Name of package {number}",
    m02TuitionPackageDefaultName: "{sessions}-lesson package",
    m02TuitionAddPackage: "Add package",
    m02TuitionRemovePackage: "Remove package {number}",
    m02TuitionDiscountNote: "Discount applies to the class per-lesson fee.",

    m02TuitionAbsenceQuestion: "Are absences charged?",
    m02TuitionAbsenceShort: "Absences",
    m02TuitionAbsence_NOT_CHARGED: "No, absences are free",
    m02TuitionAbsence_UNEXCUSED_CHARGED: "Only unexcused absences",
    m02TuitionAbsence_ALL_CHARGED: "Yes, every absence is charged",
    m02TuitionAbsenceHint:
      "Applies to prepaid and pay-after students. Cancelled lessons are never charged.",

    m02TuitionRenewChange: "Change when the next package is billed",
    m02TuitionRenewAt: "Bill the next package when",
    m02TuitionRenewAtHint: "Enter 0 to bill only when lessons run out.",

    m02TuitionPeriodQuestion: "When does each fee month start?",
    m02TuitionPeriodShort: "Fee month",
    m02TuitionPeriod_CLASS_START: "From the class start date",
    m02TuitionPeriod_CALENDAR: "Calendar month",
    m02TuitionPeriod_STUDENT_START: "From each student's start",
    m02TuitionPeriodHint_CLASS_START:
      "Each period is a full month from the start date.",
    m02TuitionPeriodHint_CALENDAR:
      "From the 1st to month end. The first month is prorated by lessons.",
    m02TuitionPeriodHint_STUDENT_START:
      "Each student has their own period from the day they join.",

    m02TuitionDueDaysChange: "Change due date",
    m02TuitionDueDays: "Due after the period ends",
    m02TuitionDueDaysHint: "Leave empty for the centre default ({days} days).",
    m02TuitionDueDaysValue: "{days} days after the period ends",

    m02TuitionExample: "Example",
    m02TuitionOnlyHeldLessons:
      "Only lessons that actually happen count. Holidays, cancelled lessons and lessons before joining are excluded.",
    m02TuitionExampleSessions_END_OF_MONTH:
      "Attended lessons in month {month} go on one bill, closed {end}, due {due}.",
    m02TuitionExampleSessions_EVERY_N_SESSIONS:
      "Every {count} lessons the class closes a fee sheet, due {days} days later.",
    m02TuitionExampleSessions_UNTIL_PAID:
      "Attended lessons add up on one bill until the family pays, due {days} days after the latest lesson. Once paid, the next lesson opens a new bill.",
    m02TuitionExampleHours_END_OF_MONTH:
      "Hours of attended lessons in month {month} go on one bill, closed {end}, due {due}.",
    m02TuitionExampleHours_EVERY_N_SESSIONS:
      "Every {count} lessons the class closes the hours on a fee sheet, due {days} days later.",
    m02TuitionExampleHours_UNTIL_PAID:
      "Hours of attended lessons add up on one bill until the family pays, due {days} days after the latest lesson. Once paid, the next lesson opens a new bill.",
    m02TuitionExamplePrepaidEnroll: "Enrolment → package bill.",
    m02TuitionExamplePrepaidRenew:
      "With {count} lessons left, the next package is billed automatically.",
    m02TuitionExamplePrepaidRenewEmpty:
      "When lessons run out, the next package is billed automatically.",
    m02TuitionExampleWeek_POSTPAID:
      "Week {from} to {to} → bill sent Monday {send}, due {due}.",
    m02TuitionExampleWeek_PREPAID:
      "Week {from} to {to} → bill sent ahead, due Monday {due}.",
    m02TuitionExampleMonth_POSTPAID:
      "Study {from} to {to} → bill sent {send}, due {due}.",
    m02TuitionExampleMonth_PREPAID:
      "Study {from} to {to} → bill sent before the period, due {due}.",
    m02TuitionExampleMonthStudent_POSTPAID:
      "Student joins {from}: period {from} to {to} → bill sent {send}, due {due}.",
    m02TuitionExampleMonthStudent_PREPAID:
      "Student joins {from}: period {from} to {to} → bill sent before the period, due {due}.",

    m02TuitionChoiceLabel: "Payment option",
    m02TuitionChoiceHint:
      "Saved with the invitation/enrolment; later fee changes to the class don't affect it.",
    m02TuitionChoiceFor: "Payment option for {name}",
    m02TuitionChoice_FULL: "Pay in full",
    m02TuitionChoice_INSTALLMENTS: "{count} instalments",
    m02TuitionChoice_POSTPAID: "Learn first, pay after",
    m02TuitionChoice_PACKAGE: "{name} · {fee}",

    m02TuitionErr_REQUIRED: "Please fill in this field.",
    m02TuitionErr_OUT_OF_RANGE: "Enter a number from {min} to {max}.",
    m02TuitionErr_INVALID: "Invalid value.",
    m02TuitionErr_PACKAGE_REQUIRED: "Prepaying needs at least one package.",
    m02TuitionErr_TOO_MANY: "Maximum reached.",
    m02TuitionErr_LESSON_FIRST: "Instalment 1 must be at lesson 1.",
    m02TuitionErr_LESSON_ORDER:
      "Each instalment's lesson must be after the previous one.",
    m02TuitionErr_TOO_LONG: "Name is too long.",
  },
  "zh-CN": {
    m02TuitionUnitQuestion: "学员缴费方式",
    m02TuitionUnit_COURSE: "整期",
    m02TuitionUnit_SESSION: "按课次",
    m02TuitionUnit_HOUR: "按小时",
    m02TuitionUnit_WEEK: "按周",
    m02TuitionUnit_MONTH: "按月",
    m02TuitionAmount_COURSE: "整期学费",
    m02TuitionAmount_SESSION: "每节课学费",
    m02TuitionAmount_HOUR: "每小时学费",
    m02TuitionAmount_WEEK: "每周学费",
    m02TuitionAmount_MONTH: "每月学费",
    m02TuitionAmountHint_COURSE: "报名时一次付清或按月分期。",
    m02TuitionAmountHint_SESSION: "按学员出勤的每节课计费。",
    m02TuitionAmountHint_HOUR: "每节出勤课按其小时数计费。",
    m02TuitionAmountHint_WEEK: "每周固定费用。",
    m02TuitionAmountHint_MONTH: "每月固定费用。",
    m02TuitionSuffix_COURSE: "₫",
    m02TuitionSuffix_SESSION: "₫/节",
    m02TuitionSuffix_HOUR: "₫/小时",
    m02TuitionSuffix_WEEK: "₫/周",
    m02TuitionSuffix_MONTH: "₫/月",
    m02TuitionSuffixSessions: "节",
    m02TuitionSuffixDays: "天",
    m02TuitionFreeHint: "免费班级请填 0。",
    m02TuitionEstimateSessions: "预计 {count} 节 ≈ 整期 {total}。",
    m02TuitionEstimatePerSession: "约合每节 {fee}。",

    m02TuitionInstallmentTitle: "分期缴费安排",
    m02TuitionInstallmentHint: "适用于报名时选择分期的学员。",
    m02TuitionInstallment_MONTHLY: "每月一期",
    m02TuitionInstallment_BY_LESSON: "按课次",
    m02TuitionInstallmentModeHint_MONTHLY: "按学习月份平均分期，每月初到期。",
    m02TuitionInstallmentModeHint_BY_LESSON:
      "在所选课次的上课日到期；该课次调整时，到期日随之调整。",
    m02TuitionInstallmentMonthlyNote:
      "期数在报名时选择。第一期在第一节课到期，之后每月 1 日到期。",
    m02TuitionInstallmentByLessonNote:
      "第 1 期总在第 1 节课到期。其余各期请填写递增的课次。",
    m02TuitionInstallmentNo: "第 {index} 期",
    m02TuitionInstallmentLessonLabel: "第 {index} 期的到期课次",
    m02TuitionInstallmentLessonSuffix: "第几节",
    m02TuitionAddInstallment: "添加一期",
    m02TuitionRemoveInstallment: "删除第 {index} 期",
    m02TuitionInstallmentEach: "{count} 期 · 每期约 {fee}",
    m02TuitionInstallmentByLessonValue: "{count} 期，第 {lessons} 节到期",

    m02TuitionTimingQuestion: "何时收费？",
    m02TuitionTiming_POSTPAID: "先上课后付费",
    m02TuitionTiming_PREPAID: "预付",
    m02TuitionTimingHint_SESSION_POSTPAID:
      "累计已上课次，按每批、月底或累计至缴清开账单。",
    m02TuitionTimingHint_SESSION_PREPAID: "购买课时包，上一节扣一节。",
    m02TuitionTimingHint_WEEK_POSTPAID: "每周账单自周一起，周结束后到期。",
    m02TuitionTimingHint_WEEK_PREPAID: "每周前发送账单，周一到期。",
    m02TuitionTimingHint_MONTH_POSTPAID: "每月账单自周期开始，周期结束后到期。",
    m02TuitionTimingHint_MONTH_PREPAID: "每月前发送账单，周期首日到期。",

    m02TuitionCycleQuestion: "后付学员何时收到账单？",
    m02TuitionCycleShort: "账单周期",
    m02TuitionCycle_EVERY_N_SESSIONS: "每批课次后",
    m02TuitionCycle_END_OF_MONTH: "月底",
    m02TuitionCycle_UNTIL_PAID: "累计至缴清",
    m02TuitionCycleHint_EVERY_N_SESSIONS: "全班每 N 节课结算一次学费表。",
    m02TuitionCycleHint_END_OF_MONTH: "1 日至月底的已上课次合并为一张账单。",
    m02TuitionCycleHint_UNTIL_PAID:
      "已上课次累计在一张账单上，随时可缴；缴清后开新账单。",
    m02TuitionCycleSessions: "每多少节结算",
    m02TuitionCycleSessionsHint: "用于本班后付学员。",
    m02TuitionCycleEvery: "每 {count} 节",
    m02TuitionPostpaidSection: "后付学员的收费方式",

    m02TuitionPackagesRequired: "预付课时包",
    m02TuitionPackagesRequiredHint: "学员报名时选择一个课时包，第一个为默认。",
    m02TuitionPackagesOptional: "预付课时包（可选）",
    m02TuitionPackagesOptionalHint:
      "若学员只后付可留空；添加课时包后学员可选择预付。",
    m02TuitionPackageSessions: "课次",
    m02TuitionPackageDiscount: "折扣 (%)",
    m02TuitionPackageName: "课时包名称",
    m02TuitionPackagePrice: "价格",
    m02TuitionPackageSessionsOf: "课时包 {number} 的课次",
    m02TuitionPackageDiscountOf: "课时包 {number} 的折扣 (%)",
    m02TuitionPackageNameOf: "课时包 {number} 的名称",
    m02TuitionPackageDefaultName: "{sessions} 节课时包",
    m02TuitionAddPackage: "添加课时包",
    m02TuitionRemovePackage: "删除课时包 {number}",
    m02TuitionDiscountNote: "折扣按班级每节课价格计算。",

    m02TuitionAbsenceQuestion: "缺勤是否扣课？",
    m02TuitionAbsenceShort: "缺勤",
    m02TuitionAbsence_NOT_CHARGED: "否，缺勤不计费",
    m02TuitionAbsence_UNEXCUSED_CHARGED: "仅无故缺勤计费",
    m02TuitionAbsence_ALL_CHARGED: "是，所有缺勤都计费",
    m02TuitionAbsenceHint: "预付和后付学员均适用。班级取消的课次从不扣课。",

    m02TuitionRenewChange: "更改发送新课时包账单的时间",
    m02TuitionRenewAt: "剩余多少节时发送新课时包账单",
    m02TuitionRenewAtHint: "填 0 表示用完后才发送。",

    m02TuitionPeriodQuestion: "每个学费月从哪天开始？",
    m02TuitionPeriodShort: "学费月",
    m02TuitionPeriod_CLASS_START: "从开课日起",
    m02TuitionPeriod_CALENDAR: "按自然月",
    m02TuitionPeriod_STUDENT_START: "从学员入学日起",
    m02TuitionPeriodHint_CLASS_START: "每期满一个月，从开课日开始。",
    m02TuitionPeriodHint_CALENDAR: "从 1 日到月底，入学当月按课次计算。",
    m02TuitionPeriodHint_STUDENT_START: "每位学员各自从入学日起计算周期。",

    m02TuitionDueDaysChange: "更改到期日",
    m02TuitionDueDays: "周期结束后到期天数",
    m02TuitionDueDaysHint: "留空则使用机构默认值（{days} 天）。",
    m02TuitionDueDaysValue: "周期结束后 {days} 天",

    m02TuitionExample: "示例",
    m02TuitionOnlyHeldLessons:
      "只计算实际上课的课次。节假日、取消的课次及入学前的课次不计。",
    m02TuitionExampleSessions_END_OF_MONTH:
      "{month} 月出勤课次合并为一张账单，{end} 结算，{due} 到期。",
    m02TuitionExampleSessions_EVERY_N_SESSIONS:
      "每 {count} 节课全班结算一次学费表，结算后 {days} 天到期。",
    m02TuitionExampleSessions_UNTIL_PAID:
      "出勤课次累计在一张账单上直至家长缴费，最近一节课后 {days} 天到期。缴清后下一节课开新账单。",
    m02TuitionExampleHours_END_OF_MONTH:
      "{month} 月出勤课次的小时数合并为一张账单，{end} 结算，{due} 到期。",
    m02TuitionExampleHours_EVERY_N_SESSIONS:
      "每 {count} 节课全班结算一次小时数，结算后 {days} 天到期。",
    m02TuitionExampleHours_UNTIL_PAID:
      "出勤课次的小时数累计在一张账单上直至家长缴费，最近一节课后 {days} 天到期。缴清后下一节课开新账单。",
    m02TuitionExamplePrepaidEnroll: "报名 → 课时包账单。",
    m02TuitionExamplePrepaidRenew: "剩余 {count} 节时自动发送新课时包账单。",
    m02TuitionExamplePrepaidRenewEmpty: "课次用完时自动发送新课时包账单。",
    m02TuitionExampleWeek_POSTPAID:
      "{from} 至 {to} 一周 → 周一 {send} 发送账单，{due} 到期。",
    m02TuitionExampleWeek_PREPAID:
      "{from} 至 {to} 一周 → 提前发送账单，周一 {due} 到期。",
    m02TuitionExampleMonth_POSTPAID:
      "{from} 至 {to} 上课 → {send} 发送账单，{due} 到期。",
    m02TuitionExampleMonth_PREPAID:
      "{from} 至 {to} 上课 → 周期前发送账单，{due} 到期。",
    m02TuitionExampleMonthStudent_POSTPAID:
      "学员 {from} 入学：周期 {from} 至 {to} → {send} 发送账单，{due} 到期。",
    m02TuitionExampleMonthStudent_PREPAID:
      "学员 {from} 入学：周期 {from} 至 {to} → 周期前发送账单，{due} 到期。",

    m02TuitionChoiceLabel: "缴费方式",
    m02TuitionChoiceHint: "随邀请/报名保存；之后修改班级学费不受影响。",
    m02TuitionChoiceFor: "{name} 的缴费方式",
    m02TuitionChoice_FULL: "一次付清",
    m02TuitionChoice_INSTALLMENTS: "分 {count} 期",
    m02TuitionChoice_POSTPAID: "先上课后付费",
    m02TuitionChoice_PACKAGE: "{name} · {fee}",

    m02TuitionErr_REQUIRED: "请填写此项。",
    m02TuitionErr_OUT_OF_RANGE: "请输入 {min} 到 {max} 之间的数字。",
    m02TuitionErr_INVALID: "值无效。",
    m02TuitionErr_PACKAGE_REQUIRED: "预付至少需要一个课时包。",
    m02TuitionErr_TOO_MANY: "已达上限。",
    m02TuitionErr_LESSON_FIRST: "第 1 期必须在第 1 节课。",
    m02TuitionErr_LESSON_ORDER: "后一期的课次必须大于前一期。",
    m02TuitionErr_TOO_LONG: "名称过长。",
  },
} as const;
