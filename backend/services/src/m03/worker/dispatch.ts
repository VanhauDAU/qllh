/**
 * Thông báo web + email cho sự kiện outbox M03 (thiết kế M03 mục 12.3).
 * Báo vắng, điểm danh và đối soát ở `./attendance`.
 * Mọi người nhận và trạng thái được đọc lại lúc gửi: buổi đã đổi/hủy tiếp,
 * học viên đã thôi học thì không gửi thư cũ.
 */
import { M03_EVENTS } from "../shared/events";
import {
  appUrl,
  classStudents,
  lessonFactsSelect,
  lessonPlace,
  lessonWhen,
  membershipStudent,
  notify,
  payloadOf,
  str,
  strings,
  system,
  workspaceOwner,
  type LessonFacts,
  type M03Email,
  type OutboxLike,
  type Tx,
} from "./common";
import {
  attendanceEmails,
  attendanceNotifications,
  isAttendanceEvent,
} from "./attendance";
import { reminderEmails, reminderNotifications } from "./reminders";

/** Tối đa số buổi liệt kê trong một email đổi lịch. */
const LIST_MAX = 10;

async function classInfo(tx: Tx, workspaceId: string, classId: string) {
  return tx.classroom.findFirst({
    where: { workspaceId, id: classId },
    select: { id: true, name: true },
  });
}

async function lessonsOf(tx: Tx, workspaceId: string, lessonIds: string[]) {
  if (!lessonIds.length) return [] as LessonFacts[];
  return tx.lesson.findMany({
    where: { workspaceId, id: { in: lessonIds } },
    select: lessonFactsSelect,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
}

const scheduleLink = () => `${appUrl()}/hocvien/lich-hoc`;

function lessonLines(lessons: readonly LessonFacts[]) {
  const shown = lessons.slice(0, LIST_MAX).map((lesson) => {
    const title = lesson.title ? ` — ${lesson.title}` : "";
    return `• ${lesson.code}${title}: ${lessonWhen(lesson)}`;
  });
  if (lessons.length > LIST_MAX)
    shown.push(
      `… và ${lessons.length - LIST_MAX} buổi khác / 另有 ${lessons.length - LIST_MAX} 节课`,
    );
  return shown.join("\n");
}

type ScheduleKind =
  | "lessons_published"
  | "lesson_rescheduled"
  | "lesson_cancelled"
  | "lesson_restored"
  | "lesson_link_updated";

const SCHEDULE_KIND: Partial<Record<string, ScheduleKind>> = {
  [M03_EVENTS.lessonsPublished]: "lessons_published",
  [M03_EVENTS.lessonRescheduled]: "lesson_rescheduled",
  [M03_EVENTS.lessonCancelled]: "lesson_cancelled",
  [M03_EVENTS.lessonRestored]: "lesson_restored",
};

/**
 * Loại thông báo của một sự kiện lịch. Sửa buổi chỉ báo học viên khi link
 * họp/hình thức đổi ("link đã cập nhật", không chứa link — SCHEDULE-045).
 */
function scheduleKindOf(event: OutboxLike): ScheduleKind | undefined {
  if (event.type === M03_EVENTS.lessonUpdated)
    return payloadOf(event).linkChanged === true
      ? "lesson_link_updated"
      : undefined;
  return SCHEDULE_KIND[event.type];
}

/**
 * Buổi còn đúng trạng thái của sự kiện lúc gửi. Công bố: chỉ buổi còn
 * SCHEDULED và chưa qua; đổi giờ/khôi phục: còn SCHEDULED; hủy: còn CANCELLED.
 */
function relevantLessons(
  kind: ScheduleKind,
  lessons: readonly LessonFacts[],
  now: Date,
) {
  switch (kind) {
    case "lessons_published":
      return lessons.filter(
        (lesson) => lesson.status === "SCHEDULED" && lesson.endsAt > now,
      );
    case "lesson_rescheduled":
    case "lesson_restored":
      return lessons.filter((lesson) => lesson.status === "SCHEDULED");
    case "lesson_link_updated":
      return lessons.filter(
        (lesson) => lesson.status === "SCHEDULED" && lesson.endsAt > now,
      );
    case "lesson_cancelled":
      return lessons.filter((lesson) => lesson.status === "CANCELLED");
  }
}

/** Công bố chỉ báo học viên đang học; thay đổi báo cả người tạm nghỉ. */
const audience = (kind: ScheduleKind) =>
  kind === "lessons_published"
    ? (["ACTIVE"] as const)
    : (["ACTIVE", "PAUSED"] as const);

async function scheduleContext(event: OutboxLike, tx: Tx) {
  const kind = scheduleKindOf(event);
  const payload = payloadOf(event);
  const workspaceId = str(payload.workspaceId);
  const classId = str(payload.classId);
  if (!kind || !workspaceId || !classId) return null;
  const klass = await classInfo(tx, workspaceId, classId);
  if (!klass) return null;
  const lessons = relevantLessons(
    kind,
    await lessonsOf(tx, workspaceId, strings(payload.lessonIds)),
    new Date(),
  );
  if (!lessons.length) return null;
  const students = await classStudents(
    tx,
    workspaceId,
    classId,
    audience(kind),
  );
  return { kind, workspaceId, klass, lessons, students };
}

function scheduleEmail(
  kind: ScheduleKind,
  className: string,
  lessons: readonly LessonFacts[],
): Omit<M03Email, "to"> {
  const first = lessons[0]!;
  const link = `Xem lịch / 查看课表: ${scheduleLink()}`;
  switch (kind) {
    case "lessons_published":
      return {
        subject: `QLLH · Lịch học mới / 新课表 · ${className}`,
        text: [
          `Lớp ${className} vừa công bố ${lessons.length} buổi học. / 班级发布了 ${lessons.length} 节课。`,
          lessonLines(lessons),
          link,
        ].join("\n\n"),
      };
    case "lesson_rescheduled":
      return {
        subject: `QLLH · Đổi giờ học / 上课时间变更 · ${className}`,
        text: [
          `Lớp ${className} đã đổi giờ ${lessons.length} buổi. Giờ mới: / 以下课次时间已变更，新时间：`,
          lessonLines(lessons),
          link,
        ].join("\n\n"),
      };
    case "lesson_cancelled":
      return {
        subject: `QLLH · Buổi học bị hủy / 课程取消 · ${className}`,
        text: [
          `Buổi ${first.code} lớp ${className} đã bị hủy. / 该课次已取消。`,
          lessonWhen(first),
          first.cancelReason ? `Lý do / 原因: ${first.cancelReason}` : "",
          "Giáo viên sẽ thông báo nếu có buổi bù. / 如有补课，老师会另行通知。",
          link,
        ]
          .filter(Boolean)
          .join("\n\n"),
      };
    case "lesson_link_updated":
      return {
        subject: `QLLH · Link học trực tuyến đã cập nhật / 在线课堂链接已更新 · ${className}`,
        text: [
          `Lớp ${className} đã cập nhật link học trực tuyến cho ${lessons.length} buổi. Hãy vào lớp bằng nút "Vào lớp" trên trang Lịch học. / 以下课次的在线课堂链接已更新，请在课表页面点击“进入课堂”。`,
          lessonLines(lessons),
          link,
        ].join("\n\n"),
      };
    case "lesson_restored":
      return {
        subject: `QLLH · Buổi học được khôi phục / 课程恢复 · ${className}`,
        text: [
          `Buổi ${first.code} lớp ${className} sẽ diễn ra như lịch cũ. / 该课次恢复，按原时间上课。`,
          lessonWhen(first),
          lessonPlace(first),
          link,
        ].join("\n\n"),
      };
  }
}

// ---------------------------------------------------------------------------
// Học viên và yêu cầu (phần students)
// ---------------------------------------------------------------------------

type MemberKind =
  "membership_paused" | "membership_returned" | "membership_withdrawn";

const MEMBER_KIND: Partial<Record<string, MemberKind>> = {
  [M03_EVENTS.membershipPaused]: "membership_paused",
  [M03_EVENTS.membershipReturned]: "membership_returned",
  [M03_EVENTS.membershipWithdrawn]: "membership_withdrawn",
};

const MEMBER_EXPECTED = {
  membership_paused: "PAUSED",
  membership_returned: "ACTIVE",
  membership_withdrawn: "WITHDRAWN",
} as const;

function memberEmail(
  kind: MemberKind,
  className: string,
  membershipId: string,
) {
  const link = `${appUrl()}/hocvien/lop-hoc/${encodeURIComponent(membershipId)}`;
  switch (kind) {
    case "membership_paused":
      return {
        subject: `QLLH · Tạm nghỉ lớp / 暂停上课 · ${className}`,
        text: `Bạn đang tạm nghỉ lớp ${className}. Khi muốn học tiếp, bạn có thể gửi yêu cầu quay lại trong trang lớp. / 您已暂停该班课程，可在班级页面申请复课。\n\n${link}`,
      };
    case "membership_returned":
      return {
        subject: `QLLH · Học lại lớp / 恢复上课 · ${className}`,
        text: `Bạn đã quay lại học lớp ${className}. / 您已恢复该班课程。\n\n${link}`,
      };
    case "membership_withdrawn":
      return {
        subject: `QLLH · Thôi học / 退课 · ${className}`,
        text: `Bạn đã thôi học lớp ${className}. Bạn vẫn xem được lịch sử học trong Lớp của tôi. / 您已退出该班，仍可查看学习记录。\n\n${link}`,
      };
  }
}

const REQUEST_KIND: Partial<
  Record<string, "request_submitted" | "request_approved" | "request_rejected">
> = {
  [M03_EVENTS.membershipRequestSubmitted]: "request_submitted",
  [M03_EVENTS.membershipRequestApproved]: "request_approved",
  [M03_EVENTS.membershipRequestRejected]: "request_rejected",
};

const REQUEST_LABEL = {
  PAUSE: "tạm nghỉ / 暂停",
  RETURN: "quay lại / 复课",
  WITHDRAW: "thôi học / 退课",
} as const;

// ---------------------------------------------------------------------------
// Điểm vào cho worker
// ---------------------------------------------------------------------------

/** Thông báo web của một sự kiện M03; trả số thông báo đã tạo. */
export async function m03NotificationsForOutbox(
  event: OutboxLike,
): Promise<number> {
  if (!event.type.startsWith("m03.")) return 0;
  const payload = payloadOf(event);
  const workspaceId = str(payload.workspaceId);
  if (!workspaceId) return 0;
  const requestId = `outbox:${event.id}`;

  if (event.type === M03_EVENTS.lessonReminder)
    return reminderNotifications(event);

  if (isAttendanceEvent(event.type))
    return attendanceNotifications(event, workspaceId, requestId);

  if (scheduleKindOf(event))
    return system(workspaceId, requestId, async (tx) => {
      const context = await scheduleContext(event, tx);
      if (!context) return 0;
      const first = context.lessons[0]!;
      return notify(tx, {
        eventId: event.id,
        workspaceId,
        category: "SCHEDULE",
        kind: context.kind,
        targetType: "Lesson",
        targetId: first.id,
        userIds: context.students.map((row) => row.userId),
        params: {
          classId: context.klass.id,
          count: context.lessons.length,
          startsAt: first.startsAt.toISOString(),
        },
      });
    });

  const memberKind = MEMBER_KIND[event.type];
  if (memberKind)
    return system(workspaceId, requestId, async (tx) => {
      const member = await membershipStudent(
        tx,
        workspaceId,
        str(payload.membershipId),
      );
      if (!member?.user || member.status !== MEMBER_EXPECTED[memberKind])
        return 0;
      return notify(tx, {
        eventId: event.id,
        workspaceId,
        category: "STUDENT",
        kind: memberKind,
        targetType: "Membership",
        targetId: member.membershipId,
        userIds: [member.user.userId],
        params: { classId: member.classId },
      });
    });

  const requestKind = REQUEST_KIND[event.type];
  if (requestKind)
    return system(workspaceId, requestId, async (tx) => {
      const request = await tx.membershipRequest.findFirst({
        where: { workspaceId, id: str(payload.requestId) },
        select: { id: true, kind: true, status: true, membershipId: true },
      });
      if (!request) return 0;
      const member = await membershipStudent(
        tx,
        workspaceId,
        request.membershipId,
      );
      if (!member) return 0;
      if (requestKind === "request_submitted") {
        if (request.status !== "PENDING") return 0;
        const owner = await workspaceOwner(tx, workspaceId);
        if (!owner) return 0;
        return notify(tx, {
          eventId: event.id,
          workspaceId,
          category: "STUDENT",
          kind: `request_submitted_${request.kind.toLowerCase()}`,
          targetType: "MembershipRequest",
          targetId: request.id,
          userIds: [owner.userId],
          params: { classId: member.classId },
        });
      }
      if (!member.user) return 0;
      return notify(tx, {
        eventId: event.id,
        workspaceId,
        category: "STUDENT",
        kind: `${requestKind}_${request.kind.toLowerCase()}`,
        targetType: "Membership",
        targetId: member.membershipId,
        userIds: [member.user.userId],
        params: { classId: member.classId },
      });
    });

  if (event.type === M03_EVENTS.classSeatReleased)
    return system(workspaceId, requestId, async (tx) => {
      const owner = await workspaceOwner(tx, workspaceId);
      const classId = str(payload.classId);
      if (!owner || !classId) return 0;
      return notify(tx, {
        eventId: event.id,
        workspaceId,
        category: "STUDENT",
        kind: "seat_released",
        targetType: "Classroom",
        targetId: classId,
        userIds: [owner.userId],
        params: { classId },
      });
    });

  if (event.type === M03_EVENTS.attendanceWarning)
    return system(workspaceId, requestId, async (tx) => {
      const owner = await workspaceOwner(tx, workspaceId);
      const member = await membershipStudent(
        tx,
        workspaceId,
        str(payload.membershipId),
      );
      if (!owner || !member || member.status !== "ACTIVE") return 0;
      return notify(tx, {
        eventId: event.id,
        workspaceId,
        category: "ATTENDANCE",
        kind: "attendance_warning",
        targetType: "Membership",
        targetId: member.membershipId,
        userIds: [owner.userId],
        params: { classId: member.classId },
      });
    });

  if (event.type === M03_EVENTS.pauseLongReminder)
    return system(workspaceId, requestId, async (tx) => {
      const owner = await workspaceOwner(tx, workspaceId);
      const member = await membershipStudent(
        tx,
        workspaceId,
        str(payload.membershipId),
      );
      if (!owner || !member || member.status !== "PAUSED") return 0;
      return notify(tx, {
        eventId: event.id,
        workspaceId,
        category: "STUDENT",
        kind: "pause_long",
        targetType: "Membership",
        targetId: member.membershipId,
        userIds: [owner.userId],
        params: {
          classId: member.classId,
          count: Number(payload.days ?? 0) || null,
        },
      });
    });

  return 0;
}

/** Email của một sự kiện M03 (mỗi người nhận một thư). */
export async function m03EmailsForOutbox(
  event: OutboxLike,
): Promise<M03Email[]> {
  if (!event.type.startsWith("m03.")) return [];
  const payload = payloadOf(event);
  const workspaceId = str(payload.workspaceId);
  if (!workspaceId) return [];
  const requestId = `outbox:${event.id}`;

  if (event.type === M03_EVENTS.lessonReminder) return reminderEmails(event);

  if (isAttendanceEvent(event.type))
    return attendanceEmails(event, workspaceId, requestId);

  if (scheduleKindOf(event))
    return system(workspaceId, requestId, async (tx) => {
      const context = await scheduleContext(event, tx);
      if (!context) return [];
      const message = scheduleEmail(
        context.kind,
        context.klass.name,
        context.lessons,
      );
      return context.students.map((row) => ({ to: row.email, ...message }));
    });

  const memberKind = MEMBER_KIND[event.type];
  if (memberKind)
    return system(workspaceId, requestId, async (tx) => {
      const member = await membershipStudent(
        tx,
        workspaceId,
        str(payload.membershipId),
      );
      if (!member?.user || member.status !== MEMBER_EXPECTED[memberKind])
        return [];
      return [
        {
          to: member.user.email,
          ...memberEmail(memberKind, member.className, member.membershipId),
        },
      ];
    });

  // Duyệt yêu cầu: email trạng thái lớp (tạm nghỉ/quay lại/thôi học) đã báo;
  // chỉ thư từ chối mang thêm phản hồi của giáo viên (R-14).
  if (event.type === M03_EVENTS.membershipRequestRejected)
    return system(workspaceId, requestId, async (tx) => {
      const request = await tx.membershipRequest.findFirst({
        where: { workspaceId, id: str(payload.requestId) },
        select: {
          kind: true,
          status: true,
          reviewReason: true,
          membershipId: true,
        },
      });
      if (!request || request.status !== "REJECTED") return [];
      const member = await membershipStudent(
        tx,
        workspaceId,
        request.membershipId,
      );
      if (!member?.user) return [];
      const link = `${appUrl()}/hocvien/lop-hoc/${encodeURIComponent(member.membershipId)}`;
      return [
        {
          to: member.user.email,
          subject: `QLLH · Yêu cầu chưa được chấp nhận / 申请未通过 · ${member.className}`,
          text: [
            `Yêu cầu ${REQUEST_LABEL[request.kind]} của bạn ở lớp ${member.className} chưa được chấp nhận. / 您的申请未通过。`,
            request.reviewReason
              ? `Phản hồi của giáo viên / 老师回复: ${request.reviewReason}`
              : "",
            link,
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ];
    });

  return [];
}
