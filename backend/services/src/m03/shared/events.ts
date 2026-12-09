/**
 * Tên sự kiện outbox/audit M03 — một nguồn duy nhất cho mọi phần (hợp đồng
 * mục 4 của m03-phan-cong.md). Payload outbox chỉ mang ID/số đếm/thời điểm:
 * không PII, không ghi chú, không link họp (thiết kế M03 mục 12.3, 13).
 * Cần tên mới → yêu cầu phần nền thêm ở đây.
 */
export const M03_EVENTS = {
  // --- Học viên và membership (students) ---
  studentNoteUpdated: "m03.student.note_updated",
  studentTagsChanged: "m03.student.tags_changed",
  studentsExported: "m03.student.exported",
  membershipPaused: "m03.membership.paused",
  membershipReturned: "m03.membership.returned",
  membershipWithdrawn: "m03.membership.withdrawn",
  membershipHistoryCorrected: "m03.membership.history_corrected",
  membershipRequestSubmitted: "m03.membership_request.submitted",
  membershipRequestWithdrawn: "m03.membership_request.withdrawn",
  membershipRequestApproved: "m03.membership_request.approved",
  membershipRequestRejected: "m03.membership_request.rejected",
  membershipRequestCancelled: "m03.membership_request.cancelled",
  /** Trả chỗ khi lớp có danh sách chờ: chỉ báo giáo viên (INVITATION-037). */
  classSeatReleased: "m03.class.seat_released",
  // --- Lịch học (schedule) ---
  recurrenceCreated: "m03.recurrence.created",
  recurrenceSplit: "m03.recurrence.split",
  lessonCreated: "m03.lesson.created",
  /** Payload: { classId, lessonIds[] } — gộp một email/lô (mục 12.3). */
  lessonsPublished: "m03.lesson.published",
  lessonRescheduled: "m03.lesson.rescheduled",
  lessonUpdated: "m03.lesson.updated",
  lessonCancelled: "m03.lesson.cancelled",
  lessonRestored: "m03.lesson.restored",
  lessonCompleted: "m03.lesson.completed",
  lessonReopened: "m03.lesson.reopened",
  lessonCorrected: "m03.lesson.corrected",
  lessonDeleted: "m03.lesson.deleted",
  holidayChanged: "m03.holiday.changed",
  // --- Điểm danh, báo vắng, đối soát (attendance) ---
  attendanceRecorded: "m03.attendance.recorded",
  attendanceCorrected: "m03.attendance.corrected",
  attendanceVoided: "m03.attendance.voided",
  attendanceExported: "m03.attendance.exported",
  rosterExceptionAdded: "m03.attendance.roster_exception",
  absenceSubmitted: "m03.absence.submitted",
  absenceEdited: "m03.absence.edited",
  absenceWithdrawn: "m03.absence.withdrawn",
  absenceApproved: "m03.absence.approved",
  absenceRejected: "m03.absence.rejected",
  absenceDecisionChanged: "m03.absence.decision_changed",
  absenceCancelled: "m03.absence.cancelled",
  /** Buổi đổi giờ sau khi đã báo vắng: cần học viên xác nhận lại. */
  absenceNeedsReconfirm: "m03.absence.needs_reconfirm",
  disputeOpened: "m03.dispute.opened",
  disputeWithdrawn: "m03.dispute.withdrawn",
  disputeResolved: "m03.dispute.resolved",
  // --- Worker (nhắc và job hằng ngày) ---
  /** Payload: { lessonId, kind, lessonVersion, userId } — ghi kèm ReminderDispatch. */
  lessonReminder: "m03.lesson.reminder",
  pauseLongReminder: "m03.membership.pause_reminder",
  attendanceWarning: "m03.attendance.warning",
} as const;

export type M03Event = (typeof M03_EVENTS)[keyof typeof M03_EVENTS];
