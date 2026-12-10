/**
 * Tên sự kiện outbox/audit M02 — một nguồn duy nhất cho cả hai nhánh. Thêm
 * mới ở đây (không viết chuỗi rời) để worker và thông báo khớp nhau.
 */
export const M02_EVENTS = {
  courseCreated: "m02.course.created",
  courseUpdated: "m02.course.updated",
  courseArchived: "m02.course.archived",
  courseRestored: "m02.course.restored",
  courseDeleted: "m02.course.deleted",
  classCreated: "m02.class.created",
  classUpdated: "m02.class.updated",
  classActivated: "m02.class.activated",
  classCapacityChanged: "m02.class.capacity_changed",
  classCourseChanged: "m02.class.course_changed",
  classCompleted: "m02.class.completed",
  classReopened: "m02.class.reopened",
  classArchived: "m02.class.archived",
  classRestored: "m02.class.restored",
  classDeleted: "m02.class.deleted",
  classCloned: "m02.class.cloned",
  classStudentsExported: "m02.class.students_exported",
  /** Payload: { assetId, ownerUserId, ownerRole, workspaceId, classId }; worker xử lý ảnh. */
  classImageUploaded: "m02.class.image_uploaded",
  admissionSettingsChanged: "m02.admission.settings_changed",
  admissionFormPublished: "m02.admission.form_published",
  applicationSubmitted: "m02.application.submitted",
  applicationVerificationRequested: "m02.application.verification_requested",
  applicationAccessRequested: "m02.application.access_requested",
  applicationVerified: "m02.application.verified",
  applicationUpdated: "m02.application.updated",
  applicationWithdrawn: "m02.application.withdrawn",
  applicationRejected: "m02.application.rejected",
  applicationReopened: "m02.application.reopened",
  applicationCancelled: "m02.application.cancelled",
  applicationsExported: "m02.application.exported",
  waitlistJoined: "m02.waitlist.joined",
  waitlistReordered: "m02.waitlist.reordered",
  waitlistSeatAvailable: "m02.waitlist.seat_available",
  invitationIssued: "m02.invitation.issued",
  invitationResent: "m02.invitation.resent",
  invitationRevoked: "m02.invitation.revoked",
  invitationReissued: "m02.invitation.reissued",
  invitationAccepted: "m02.invitation.accepted",
  invitationDeclined: "m02.invitation.declined",
  invitationExpired: "m02.invitation.expired",
  invitationReminder: "m02.invitation.reminder",
  invitationLinkRequested: "m02.invitation.link_requested",
  studentActivated: "m02.student.activated",
  /** Cấp mật khẩu tạm (ADR 0009). Payload: { issueId } khi cần gửi email; không chứa mật khẩu. */
  studentCredentialIssued: "m02.student.credential_issued",
  /** Chỉ audit: giáo viên xem / xuất danh sách mật khẩu tạm. */
  studentCredentialsViewed: "m02.student.credentials_viewed",
  studentCredentialsExported: "m02.student.credentials_exported",
  /** Chỉ audit: học viên hoàn tất đăng nhập lần đầu. */
  studentFirstLoginCompleted: "m02.student.first_login_completed",
  membershipCreated: "m02.membership.created",
  /** Job hằng ngày: đơn chờ > 48 giờ (ADMISSION-036). Payload: { workspaceId, count, date }. */
  applicationStaleReminder: "m02.application.stale_reminder",
  /** Job hằng ngày: danh sách chờ > 30 ngày (INVITATION-041). Payload: { workspaceId, count, date }. */
  waitlistStaleReminder: "m02.waitlist.stale_reminder",
  /** Job hằng ngày tự sửa bộ đếm WorkspaceUsage lệch (chỉ audit, không outbox). */
  usageReconciled: "m02.usage.reconciled",
} as const;

export type M02Event = (typeof M02_EVENTS)[keyof typeof M02_EVENTS];
