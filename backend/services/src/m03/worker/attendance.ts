/**
 * Thông báo web + email cho báo vắng, điểm danh và đối soát (thiết kế M03
 * mục 12.3 — bảng N22; SQ-M03-05):
 *
 * | Sự kiện                               | Web       | Email                                   |
 * | ------------------------------------- | --------- | --------------------------------------- |
 * | Báo vắng mới/sửa/rút, cần xác nhận lại | Giáo viên | Không                                   |
 * | Buổi đổi giờ, cần xác nhận lại        | Học viên  | Có (SQ-M03-05)                          |
 * | Duyệt/từ chối/đổi quyết định báo vắng | Học viên  | Từ chối, đổi quyết định, duyệt có phản hồi (R-14) |
 * | Lưu điểm danh lần đầu                 | Học viên  | Không                                   |
 * | Sửa/vô hiệu kết quả đã có             | Học viên  | Có                                      |
 * | Mở/rút đối soát                       | Giáo viên | Không                                   |
 * | Trả lời đối soát                      | Học viên  | Có (phản hồi của giáo viên)             |
 *
 * Mọi trạng thái đọc lại lúc gửi: báo vắng đã rút/đổi tiếp thì không gửi thư
 * cũ. Email chỉ có link tới trang trong QLLH; không link họp, ghi chú nội bộ
 * (`AttendancePrivateNote`, lý do vô hiệu/sửa) hay token (NOTIFY-011).
 */
import { M03_EVENTS } from "../shared/events";
import {
  appUrl,
  lessonWhen,
  membershipStudent,
  notify,
  payloadOf,
  str,
  strings,
  system,
  userLocales,
  workspaceOwner,
  type Locale,
  type M03Email,
  type OutboxLike,
  type Tx,
} from "./common";

type AttendanceStatus =
  "PRESENT" | "LATE" | "EXCUSED_ABSENCE" | "UNEXCUSED_ABSENCE";

type LessonBrief = {
  code: string;
  classId: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
};

const lessonBriefSelect = {
  code: true,
  classId: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
} as const;

type Copy = { subject: string; lines: (string | null | false)[] };
type Render = (locale: Locale) => Copy;

/** Thông báo web cần ghi (một đối tượng, nhiều người nhận). */
type Note = {
  kind: string;
  targetType: "AbsenceRequest" | "AttendanceDispute" | "Membership";
  targetId: string;
  userIds: string[];
  params: Record<string, unknown>;
};

/** Email cần gửi; locale đọc sau khi đóng transaction SYSTEM. */
type Mail = {
  userId: string;
  to: string;
  className: string;
  link: string;
  render: Render;
};

/** Giới hạn tiêu đề của job email (`mailSchema`). */
const SUBJECT_MAX = 200;

type Plan = { notes: Note[]; mails: Mail[] };

const EMPTY: Plan = { notes: [], mails: [] };

const HANDLED = new Set<string>([
  M03_EVENTS.absenceSubmitted,
  M03_EVENTS.absenceEdited,
  M03_EVENTS.absenceWithdrawn,
  M03_EVENTS.absenceNeedsReconfirm,
  M03_EVENTS.absenceApproved,
  M03_EVENTS.absenceRejected,
  M03_EVENTS.absenceDecisionChanged,
  M03_EVENTS.attendanceRecorded,
  M03_EVENTS.attendanceCorrected,
  M03_EVENTS.attendanceVoided,
  M03_EVENTS.disputeOpened,
  M03_EVENTS.disputeWithdrawn,
  M03_EVENTS.disputeResolved,
]);

export const isAttendanceEvent = (type: string) => HANDLED.has(type);

const INTL_LOCALE = { vi: "vi-VN", en: "en-GB", "zh-CN": "zh-CN" } as const;
const when = (lesson: LessonBrief, locale: Locale) =>
  lessonWhen(lesson, INTL_LOCALE[locale]);

const STATUS_LABEL: Record<Locale, Record<AttendanceStatus, string>> = {
  vi: {
    PRESENT: "Có mặt",
    LATE: "Đi muộn",
    EXCUSED_ABSENCE: "Vắng có phép",
    UNEXCUSED_ABSENCE: "Vắng không phép",
  },
  en: {
    PRESENT: "Present",
    LATE: "Late",
    EXCUSED_ABSENCE: "Excused absence",
    UNEXCUSED_ABSENCE: "Unexcused absence",
  },
  "zh-CN": {
    PRESENT: "出勤",
    LATE: "迟到",
    EXCUSED_ABSENCE: "请假",
    UNEXCUSED_ABSENCE: "缺勤",
  },
};

const LINK_LABEL: Record<Locale, string> = {
  vi: "Xem chi tiết",
  en: "View details",
  "zh-CN": "查看详情",
};

const memberLink = (membershipId: string, tab: "bao-vang" | "chuyen-can") =>
  `${appUrl()}/hocvien/lop-hoc/${encodeURIComponent(membershipId)}?tab=${tab}`;

/** Tham số hiển thị của thông báo web: chỉ ID lớp và giờ buổi (không PII). */
const lessonParams = (lesson: LessonBrief) => ({
  classId: lesson.classId,
  startsAt: lesson.startsAt.toISOString(),
});

// ---------------------------------------------------------------------------
// Nội dung email (ba locale)
// ---------------------------------------------------------------------------

function absenceDecisionCopy(input: {
  status: "APPROVED" | "REJECTED";
  changed: boolean;
  code: string;
  className: string;
  lesson: LessonBrief;
  reviewNote: string | null;
  rejectReason: string | null;
}): Render {
  const { code, className, lesson } = input;
  const rejected = input.status === "REJECTED";
  return (locale) => {
    switch (locale) {
      case "vi":
        return {
          subject: rejected
            ? `Báo vắng chưa được chấp nhận`
            : `Báo vắng đã được duyệt`,
          lines: [
            input.changed &&
              "Giáo viên đã thay đổi quyết định với báo vắng của bạn.",
            rejected
              ? `Báo vắng ${code} cho buổi ${lesson.code} lớp ${className} chưa được chấp nhận.`
              : `Báo vắng ${code} cho buổi ${lesson.code} lớp ${className} đã được duyệt.`,
            when(lesson, locale),
            rejected && input.rejectReason && `Lý do: ${input.rejectReason}`,
            input.reviewNote && `Phản hồi của giáo viên: ${input.reviewNote}`,
            rejected && "Nếu vẫn không thể tham gia, hãy liên hệ giáo viên.",
          ],
        };
      case "en":
        return {
          subject: rejected
            ? `Absence request not accepted`
            : `Absence request approved`,
          lines: [
            input.changed &&
              "Your teacher changed the decision on your absence request.",
            rejected
              ? `Your absence request ${code} for lesson ${lesson.code} (${className}) was not accepted.`
              : `Your absence request ${code} for lesson ${lesson.code} (${className}) was approved.`,
            when(lesson, locale),
            rejected && input.rejectReason && `Reason: ${input.rejectReason}`,
            input.reviewNote && `Teacher's reply: ${input.reviewNote}`,
            rejected &&
              "If you still cannot attend, please contact your teacher.",
          ],
        };
      case "zh-CN":
        return {
          subject: rejected ? `请假申请未通过` : `请假申请已批准`,
          lines: [
            input.changed && "老师已更改对您请假申请的处理结果。",
            rejected
              ? `您为 ${className} 课次 ${lesson.code} 提交的请假申请 ${code} 未通过。`
              : `您为 ${className} 课次 ${lesson.code} 提交的请假申请 ${code} 已批准。`,
            when(lesson, locale),
            rejected && input.rejectReason && `原因：${input.rejectReason}`,
            input.reviewNote && `老师回复：${input.reviewNote}`,
            rejected && "如仍无法上课，请联系老师。",
          ],
        };
    }
  };
}

function reconfirmCopy(
  code: string,
  className: string,
  lesson: LessonBrief,
): Render {
  return (locale) => {
    switch (locale) {
      case "vi":
        return {
          subject: `Buổi học đổi giờ — xác nhận lại báo vắng`,
          lines: [
            `Buổi ${lesson.code} lớp ${className} đã đổi giờ. Báo vắng ${code} của bạn cần được xác nhận lại.`,
            `Giờ mới: ${when(lesson, locale)}`,
            "Hãy mở trang lớp để xác nhận lại hoặc rút báo vắng.",
          ],
        };
      case "en":
        return {
          subject: `Lesson rescheduled — please reconfirm your absence`,
          lines: [
            `Lesson ${lesson.code} (${className}) has been rescheduled. Your absence request ${code} needs to be reconfirmed.`,
            `New time: ${when(lesson, locale)}`,
            "Open the class page to reconfirm or withdraw it.",
          ],
        };
      case "zh-CN":
        return {
          subject: `课程时间变更，请重新确认请假`,
          lines: [
            `${className} 的课次 ${lesson.code} 时间已变更，您的请假申请 ${code} 需要重新确认。`,
            `新时间：${when(lesson, locale)}`,
            "请在班级页面重新确认或撤回请假。",
          ],
        };
    }
  };
}

function correctedCopy(
  className: string,
  lesson: LessonBrief,
  status: AttendanceStatus,
): Render {
  return (locale) => {
    const label = STATUS_LABEL[locale][status];
    switch (locale) {
      case "vi":
        return {
          subject: `Kết quả điểm danh đã được sửa`,
          lines: [
            `Giáo viên đã sửa kết quả điểm danh buổi ${lesson.code} lớp ${className}.`,
            when(lesson, locale),
            `Kết quả hiện tại: ${label}`,
            "Nếu thấy chưa đúng, bạn có thể gửi đối soát trong trang lớp.",
          ],
        };
      case "en":
        return {
          subject: `Attendance result updated`,
          lines: [
            `Your teacher updated your attendance for lesson ${lesson.code} (${className}).`,
            when(lesson, locale),
            `Current result: ${label}`,
            "If it looks wrong, you can submit a dispute from the class page.",
          ],
        };
      case "zh-CN":
        return {
          subject: `考勤结果已修改`,
          lines: [
            `老师修改了您在 ${className} 课次 ${lesson.code} 的考勤结果。`,
            when(lesson, locale),
            `当前结果：${label}`,
            "如有疑问，可在班级页面提交考勤申诉。",
          ],
        };
    }
  };
}

function voidedCopy(className: string, lesson: LessonBrief): Render {
  return (locale) => {
    switch (locale) {
      case "vi":
        return {
          subject: `Kết quả điểm danh đã bị vô hiệu`,
          lines: [
            `Giáo viên đã vô hiệu kết quả điểm danh buổi ${lesson.code} lớp ${className}. Kết quả này không còn được tính vào chuyên cần.`,
            when(lesson, locale),
          ],
        };
      case "en":
        return {
          subject: `Attendance result voided`,
          lines: [
            `Your teacher voided your attendance result for lesson ${lesson.code} (${className}). It no longer counts toward your attendance rate.`,
            when(lesson, locale),
          ],
        };
      case "zh-CN":
        return {
          subject: `考勤结果已作废`,
          lines: [
            `老师已作废您在 ${className} 课次 ${lesson.code} 的考勤结果，该结果不再计入出勤率。`,
            when(lesson, locale),
          ],
        };
    }
  };
}

function disputeResolvedCopy(input: {
  changed: boolean;
  className: string;
  lesson: LessonBrief;
  status: AttendanceStatus | null;
  response: string | null;
}): Render {
  const { changed, className, lesson } = input;
  return (locale) => {
    const label = input.status ? STATUS_LABEL[locale][input.status] : null;
    switch (locale) {
      case "vi":
        return {
          subject: `Đối soát điểm danh đã được trả lời`,
          lines: [
            changed
              ? `Giáo viên đã trả lời đối soát điểm danh buổi ${lesson.code} lớp ${className} và sửa kết quả.`
              : `Giáo viên đã trả lời đối soát điểm danh buổi ${lesson.code} lớp ${className} và giữ nguyên kết quả.`,
            when(lesson, locale),
            label && `Kết quả hiện tại: ${label}`,
            input.response && `Phản hồi của giáo viên: ${input.response}`,
          ],
        };
      case "en":
        return {
          subject: `Attendance dispute answered`,
          lines: [
            changed
              ? `Your teacher answered your dispute for lesson ${lesson.code} (${className}) and updated the result.`
              : `Your teacher answered your dispute for lesson ${lesson.code} (${className}) and kept the result unchanged.`,
            when(lesson, locale),
            label && `Current result: ${label}`,
            input.response && `Teacher's reply: ${input.response}`,
          ],
        };
      case "zh-CN":
        return {
          subject: `考勤申诉已回复`,
          lines: [
            changed
              ? `老师已回复您对 ${className} 课次 ${lesson.code} 的考勤申诉，并修改了结果。`
              : `老师已回复您对 ${className} 课次 ${lesson.code} 的考勤申诉，并维持原结果。`,
            when(lesson, locale),
            label && `当前结果：${label}`,
            input.response && `老师回复：${input.response}`,
          ],
        };
    }
  };
}

// ---------------------------------------------------------------------------
// Đọc lại trạng thái và lập kế hoạch gửi
// ---------------------------------------------------------------------------

async function absenceOf(tx: Tx, workspaceId: string, id: string) {
  if (!id) return null;
  return tx.absenceRequest.findFirst({
    where: { workspaceId, id },
    select: {
      id: true,
      code: true,
      status: true,
      source: true,
      needsReconfirm: true,
      reviewNote: true,
      rejectReason: true,
      membershipId: true,
      lesson: { select: lessonBriefSelect },
    },
  });
}

async function absencePlan(
  event: OutboxLike,
  tx: Tx,
  workspaceId: string,
): Promise<Plan> {
  const payload = payloadOf(event);
  const absence = await absenceOf(tx, workspaceId, str(payload.requestId));
  if (!absence) return EMPTY;
  const params = lessonParams(absence.lesson);

  const teacherNote = async (kind: string): Promise<Plan> => {
    const owner = await workspaceOwner(tx, workspaceId);
    if (!owner) return EMPTY;
    return {
      notes: [
        {
          kind,
          targetType: "AbsenceRequest",
          targetId: absence.id,
          userIds: [owner.userId],
          params,
        },
      ],
      mails: [],
    };
  };

  switch (event.type) {
    case M03_EVENTS.absenceSubmitted:
      // Giáo viên ghi thay thì chính họ đã biết; chỉ báo khi học viên gửi.
      return absence.status === "PENDING" && absence.source === "STUDENT"
        ? teacherNote("absence_submitted")
        : EMPTY;
    case M03_EVENTS.absenceEdited:
      return absence.status === "PENDING" || absence.status === "APPROVED"
        ? teacherNote("absence_edited")
        : EMPTY;
    case M03_EVENTS.absenceWithdrawn:
      return absence.status === "WITHDRAWN"
        ? teacherNote("absence_withdrawn")
        : EMPTY;
  }

  const member = await membershipStudent(tx, workspaceId, absence.membershipId);
  if (!member) return EMPTY;
  const student = member.user;
  const studentNote = (kind: string): Note[] =>
    student
      ? [
          {
            kind,
            targetType: "Membership",
            targetId: member.membershipId,
            userIds: [student.userId],
            params,
          },
        ]
      : [];
  const link = memberLink(member.membershipId, "bao-vang");

  if (event.type === M03_EVENTS.absenceNeedsReconfirm) {
    if (
      !absence.needsReconfirm ||
      (absence.status !== "PENDING" && absence.status !== "APPROVED")
    )
      return EMPTY;
    const teacher = await teacherNote("absence_needs_reconfirm");
    return {
      notes: [...teacher.notes, ...studentNote("absence_reconfirm")],
      mails: student
        ? [
            {
              userId: student.userId,
              to: student.email,
              className: member.className,
              link,
              render: reconfirmCopy(
                absence.code,
                member.className,
                absence.lesson,
              ),
            },
          ]
        : [],
    };
  }

  // Xử lý báo vắng: trạng thái hiện tại phải khớp sự kiện (đã đổi tiếp thì
  // sự kiện sau sẽ báo).
  const status = absence.status;
  if (status !== "APPROVED" && status !== "REJECTED") return EMPTY;
  const changed = event.type === M03_EVENTS.absenceDecisionChanged;
  if (
    (event.type === M03_EVENTS.absenceApproved && status !== "APPROVED") ||
    (event.type === M03_EVENTS.absenceRejected && status !== "REJECTED")
  )
    return EMPTY;
  const kind = status === "APPROVED" ? "absence_approved" : "absence_rejected";
  // R-14: email khi từ chối, khi đổi quyết định, hoặc duyệt kèm phản hồi.
  const important = status === "REJECTED" || changed || !!absence.reviewNote;
  return {
    notes: studentNote(kind),
    mails:
      student && important
        ? [
            {
              userId: student.userId,
              to: student.email,
              className: member.className,
              link,
              render: absenceDecisionCopy({
                status,
                changed,
                code: absence.code,
                className: member.className,
                lesson: absence.lesson,
                reviewNote: absence.reviewNote,
                rejectReason: absence.rejectReason,
              }),
            },
          ]
        : [],
  };
}

async function attendanceRows(tx: Tx, workspaceId: string, ids: string[]) {
  if (!ids.length) return [];
  return tx.attendance.findMany({
    where: { workspaceId, id: { in: ids } },
    select: {
      id: true,
      status: true,
      voidedAt: true,
      roster: {
        select: { membershipId: true, lesson: { select: lessonBriefSelect } },
      },
    },
    orderBy: { id: "asc" },
  });
}

async function attendancePlan(
  event: OutboxLike,
  tx: Tx,
  workspaceId: string,
): Promise<Plan> {
  const payload = payloadOf(event);
  // Sửa khi trả lời đối soát: `dispute.resolved` báo thay (tránh hai thư).
  if (str(payload.disputeId)) return EMPTY;
  const plan: Plan = { notes: [], mails: [] };

  const add = async (
    rows: Awaited<ReturnType<typeof attendanceRows>>,
    kind: "attendance_recorded" | "attendance_corrected" | "attendance_voided",
  ) => {
    for (const row of rows) {
      const member = await membershipStudent(
        tx,
        workspaceId,
        row.roster.membershipId,
      );
      if (!member?.user) continue;
      const lesson = row.roster.lesson;
      plan.notes.push({
        kind,
        targetType: "Membership",
        targetId: member.membershipId,
        userIds: [member.user.userId],
        params: lessonParams(lesson),
      });
      if (kind === "attendance_recorded") continue;
      plan.mails.push({
        userId: member.user.userId,
        to: member.user.email,
        className: member.className,
        link: memberLink(member.membershipId, "chuyen-can"),
        render:
          kind === "attendance_voided"
            ? voidedCopy(member.className, lesson)
            : correctedCopy(member.className, lesson, row.status),
      });
    }
  };

  if (event.type === M03_EVENTS.attendanceVoided) {
    const rows = await attendanceRows(tx, workspaceId, [
      str(payload.attendanceId),
    ]);
    await add(
      rows.filter((row) => row.voidedAt),
      "attendance_voided",
    );
    return plan;
  }

  const lessonId = str(payload.lessonId);
  let recordedIds = strings(payload.recordedIds);
  // Sự kiện cũ (trước khi payload mang ID): lần lưu đầu báo mọi kết quả.
  if (
    !Array.isArray(payload.recordedIds) &&
    event.type === M03_EVENTS.attendanceRecorded &&
    lessonId
  )
    recordedIds = (
      await tx.attendance.findMany({
        where: { workspaceId, roster: { lessonId } },
        select: { id: true },
      })
    ).map((row) => row.id);
  const live = (rows: Awaited<ReturnType<typeof attendanceRows>>) =>
    rows.filter((row) => !row.voidedAt);
  await add(
    live(await attendanceRows(tx, workspaceId, recordedIds)),
    "attendance_recorded",
  );
  await add(
    live(await attendanceRows(tx, workspaceId, strings(payload.correctedIds))),
    "attendance_corrected",
  );
  return plan;
}

async function disputePlan(
  event: OutboxLike,
  tx: Tx,
  workspaceId: string,
): Promise<Plan> {
  const payload = payloadOf(event);
  const id = str(payload.disputeId);
  if (!id) return EMPTY;
  const dispute = await tx.attendanceDispute.findFirst({
    where: { workspaceId, id },
    select: {
      id: true,
      status: true,
      response: true,
      attendance: {
        select: {
          status: true,
          voidedAt: true,
          roster: {
            select: {
              membershipId: true,
              lesson: { select: lessonBriefSelect },
            },
          },
        },
      },
    },
  });
  if (!dispute) return EMPTY;
  const lesson = dispute.attendance.roster.lesson;
  const params = lessonParams(lesson);

  if (
    (event.type === M03_EVENTS.disputeOpened && dispute.status === "OPEN") ||
    (event.type === M03_EVENTS.disputeWithdrawn &&
      dispute.status === "WITHDRAWN")
  ) {
    const owner = await workspaceOwner(tx, workspaceId);
    if (!owner) return EMPTY;
    return {
      notes: [
        {
          kind:
            event.type === M03_EVENTS.disputeOpened
              ? "dispute_opened"
              : "dispute_withdrawn",
          targetType: "AttendanceDispute",
          targetId: dispute.id,
          userIds: [owner.userId],
          params,
        },
      ],
      mails: [],
    };
  }

  if (
    event.type !== M03_EVENTS.disputeResolved ||
    (dispute.status !== "RESOLVED_CHANGED" &&
      dispute.status !== "RESOLVED_UNCHANGED")
  )
    return EMPTY;
  const member = await membershipStudent(
    tx,
    workspaceId,
    dispute.attendance.roster.membershipId,
  );
  if (!member?.user) return EMPTY;
  const changed = dispute.status === "RESOLVED_CHANGED";
  return {
    notes: [
      {
        kind: changed
          ? "dispute_resolved_changed"
          : "dispute_resolved_unchanged",
        targetType: "Membership",
        targetId: member.membershipId,
        userIds: [member.user.userId],
        params,
      },
    ],
    mails: [
      {
        userId: member.user.userId,
        to: member.user.email,
        className: member.className,
        link: memberLink(member.membershipId, "chuyen-can"),
        render: disputeResolvedCopy({
          changed,
          className: member.className,
          lesson,
          status: dispute.attendance.voidedAt
            ? null
            : dispute.attendance.status,
          response: dispute.response,
        }),
      },
    ],
  };
}

function planFor(event: OutboxLike, tx: Tx, workspaceId: string) {
  if (event.type.startsWith("m03.absence."))
    return absencePlan(event, tx, workspaceId);
  if (event.type.startsWith("m03.dispute."))
    return disputePlan(event, tx, workspaceId);
  return attendancePlan(event, tx, workspaceId);
}

/** Thông báo web của sự kiện báo vắng/điểm danh/đối soát; trả số đã tạo. */
export async function attendanceNotifications(
  event: OutboxLike,
  workspaceId: string,
  requestId: string,
) {
  return system(workspaceId, requestId, async (tx) => {
    const plan = await planFor(event, tx, workspaceId);
    let created = 0;
    for (const note of plan.notes)
      created += await notify(tx, {
        eventId: event.id,
        workspaceId,
        category: "ATTENDANCE",
        ...note,
      });
    return created;
  });
}

/** Email của sự kiện báo vắng/điểm danh/đối soát (mỗi người nhận một thư). */
export async function attendanceEmails(
  event: OutboxLike,
  workspaceId: string,
  requestId: string,
): Promise<M03Email[]> {
  const plan = await system(workspaceId, requestId, (tx) =>
    planFor(event, tx, workspaceId),
  );
  const emails: M03Email[] = [];
  for (const mail of plan.mails) {
    const locales = await userLocales(mail.userId, requestId);
    const copies = locales.map((locale) => mail.render(locale));
    const label = locales.map((locale) => LINK_LABEL[locale]).join(" / ");
    const head = `QLLH · ${copies.map((copy) => copy.subject).join(" / ")}`;
    const subject = `${head} · ${mail.className}`;
    emails.push({
      to: mail.to,
      // Tên lớp dài: cắt tên lớp, không cắt phần nội dung chính.
      subject:
        subject.length <= SUBJECT_MAX
          ? subject
          : `${subject.slice(0, SUBJECT_MAX - 1)}…`,
      text: [
        ...copies.map((copy) =>
          copy.lines.filter((line): line is string => !!line).join("\n"),
        ),
        `${label}: ${mail.link}`,
      ].join("\n\n"),
    });
  }
  return emails;
}
