/**
 * Tên sự kiện outbox/audit M02 — một nguồn duy nhất cho cả hai nhánh. Thêm
 * mới ở đây (không viết chuỗi rời) để worker và thông báo khớp nhau.
 */
export const M02_EVENTS = {
  courseCreated: "m02.course.created",
  courseUpdated: "m02.course.updated",
  courseArchived: "m02.course.archived",
  courseRestored: "m02.course.restored",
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
  admissionSettingsChanged: "m02.admission.settings_changed",
  admissionFormPublished: "m02.admission.form_published",
  applicationSubmitted: "m02.application.submitted",
  applicationVerified: "m02.application.verified",
  applicationUpdated: "m02.application.updated",
  applicationWithdrawn: "m02.application.withdrawn",
  applicationRejected: "m02.application.rejected",
  applicationReopened: "m02.application.reopened",
  applicationCancelled: "m02.application.cancelled",
  waitlistJoined: "m02.waitlist.joined",
  waitlistReordered: "m02.waitlist.reordered",
  invitationIssued: "m02.invitation.issued",
  invitationResent: "m02.invitation.resent",
  invitationRevoked: "m02.invitation.revoked",
  invitationReissued: "m02.invitation.reissued",
  invitationAccepted: "m02.invitation.accepted",
  invitationDeclined: "m02.invitation.declined",
  invitationExpired: "m02.invitation.expired",
  membershipCreated: "m02.membership.created",
} as const;

export type M02Event = (typeof M02_EVENTS)[keyof typeof M02_EVENTS];
