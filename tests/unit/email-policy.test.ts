// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  emailPolicy,
  isEssentialEventEmail,
  shouldEmailEvent,
  shouldSendSecurityAlert,
} from "../../backend/services/src/email/policy";
import { M02_EVENTS } from "../../backend/services/src/m02/shared/events";
import { M03_EVENTS } from "../../backend/services/src/m03/shared/events";
import { M04_EVENTS } from "@qllh/domain";

describe("Chính sách email giai đoạn đầu (ADR 0010)", () => {
  it("mặc định essential; chỉ 'all' mới bật lại toàn bộ", () => {
    expect(emailPolicy(undefined)).toBe("essential");
    expect(emailPolicy("")).toBe("essential");
    expect(emailPolicy("lung tung")).toBe("essential");
    expect(emailPolicy(" ALL ")).toBe("all");
  });

  it("giữ email link một lần, mật khẩu tạm, tuyển sinh và khóa tài khoản", () => {
    for (const type of [
      "identity.teacher.activation.requested",
      "identity.admin.activation.requested",
      "identity.role-change.consent.requested",
      "identity.account.locked",
      "identity.account.unlocked",
      "identity.account.deletion.requested",
      M02_EVENTS.applicationVerificationRequested,
      M02_EVENTS.applicationAccessRequested,
      M02_EVENTS.applicationVerified,
      M02_EVENTS.applicationRejected,
      M02_EVENTS.invitationIssued,
      M02_EVENTS.invitationResent,
      M02_EVENTS.invitationReissued,
      // Nhắc xoay token: bỏ thư này thì link cũ đã chết.
      M02_EVENTS.invitationReminder,
      M02_EVENTS.invitationLinkRequested,
      M02_EVENTS.studentCredentialIssued,
      "m04.quota.threshold",
    ])
      expect(isEssentialEventEmail(type), type).toBe(true);
  });

  it("M03 chỉ giữ hủy và đổi giờ buổi học", () => {
    expect(isEssentialEventEmail(M03_EVENTS.lessonCancelled)).toBe(true);
    expect(isEssentialEventEmail(M03_EVENTS.lessonRescheduled)).toBe(true);
    for (const type of [
      M03_EVENTS.lessonReminder,
      M03_EVENTS.lessonsPublished,
      M03_EVENTS.lessonRestored,
      M03_EVENTS.attendanceCorrected,
      M03_EVENTS.attendanceVoided,
      M03_EVENTS.absenceRejected,
      M03_EVENTS.absenceNeedsReconfirm,
      M03_EVENTS.disputeResolved,
      M03_EVENTS.membershipWithdrawn,
      M03_EVENTS.membershipRequestRejected,
    ])
      expect(isEssentialEventEmail(type), type).toBe(false);
  });

  it("bỏ thư thông tin đã có thông báo trong ứng dụng", () => {
    for (const type of [
      "identity.teacher.activated",
      M02_EVENTS.invitationRevoked,
      M02_EVENTS.invitationExpired,
      M02_EVENTS.waitlistSeatAvailable,
      M02_EVENTS.classCompleted,
    ])
      expect(isEssentialEventEmail(type), type).toBe(false);
  });

  it("vào lớp: chỉ gửi khi giáo viên thêm, không gửi khi tự nhận lời mời", () => {
    expect(
      isEssentialEventEmail(M02_EVENTS.invitationAccepted, {
        addedByTeacher: true,
      }),
    ).toBe(true);
    expect(isEssentialEventEmail(M02_EVENTS.invitationAccepted, {})).toBe(
      false,
    );
  });

  it("email nhận xét buổi học không thiết yếu (ADR 0013, Q05)", () => {
    for (const type of [M04_EVENTS.feedbackSent, M04_EVENTS.feedbackUpdated]) {
      expect(isEssentialEventEmail(type, {})).toBe(false);
      expect(shouldEmailEvent(type, {}, "essential")).toBe(false);
      expect(shouldEmailEvent(type, {}, "all")).toBe(true);
    }
  });

  it("EMAIL_POLICY=all gửi mọi email", () => {
    expect(shouldEmailEvent(M03_EVENTS.lessonReminder, {}, "all")).toBe(true);
    expect(shouldEmailEvent(M03_EVENTS.lessonReminder, {}, "essential")).toBe(
      false,
    );
  });

  it("cảnh báo bảo mật: giữ đổi mật khẩu và tắt TOTP", () => {
    expect(shouldSendSecurityAlert("/change-password", "essential")).toBe(true);
    expect(shouldSendSecurityAlert("/two-factor/disable", "essential")).toBe(
      true,
    );
    for (const path of [
      "/sign-in/email",
      "/callback/google",
      "/link-social",
      "/unlink-account",
      "/two-factor/enable",
    ]) {
      expect(shouldSendSecurityAlert(path, "essential"), path).toBe(false);
      expect(shouldSendSecurityAlert(path, "all"), path).toBe(true);
    }
  });
});
