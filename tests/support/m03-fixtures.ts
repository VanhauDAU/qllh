import type { createDatabaseClient } from "@qllh/database";
import { formatLessonCode, type MembershipStatus } from "@qllh/domain";
import { encryptField } from "@qllh/services";

type Owner = ReturnType<typeof createDatabaseClient>;

/*
 * Dữ liệu tạm M03 cho test (không phải seed). Ghi bằng client owner (bỏ qua
 * RLS) để dựng trạng thái nhanh; lệnh nghiệp vụ trong test vẫn phải đi qua
 * service và ngữ cảnh RLS thật. Phần nền sở hữu file này (m03-phan-cong.md
 * mục 3): cần builder mới → ghi yêu cầu trong nhật ký.
 */

/** Xóa dữ liệu M03 của workspace tạm. Gọi từ cleanupM02 trước khi xóa membership. */
export async function cleanupM03(owner: Owner, workspaceIds: string[]) {
  if (workspaceIds.length === 0) return;
  const ws = { workspaceId: { in: workspaceIds } };
  await owner.attendanceDispute.deleteMany({ where: ws });
  await owner.attendanceRevision.deleteMany({ where: ws });
  await owner.attendancePrivateNote.deleteMany({ where: ws });
  await owner.attendance.deleteMany({ where: ws });
  await owner.attendanceRoster.deleteMany({ where: ws });
  await owner.attendanceDraft.deleteMany({ where: ws });
  await owner.absenceRevision.deleteMany({ where: ws });
  await owner.absenceRequest.deleteMany({ where: ws });
  await owner.reminderDispatch.deleteMany({ where: ws });
  await owner.lessonJoinEvent.deleteMany({ where: ws });
  await owner.lessonRevision.deleteMany({ where: ws });
  await owner.lessonPrivateNote.deleteMany({ where: ws });
  // FK tự tham chiếu là RESTRICT: xóa con (buổi bù, chuỗi tách, bản sửa) trước.
  await owner.$executeRaw`DELETE FROM "Lesson" WHERE "workspaceId" = ANY(${workspaceIds}) AND "makeupForId" IS NOT NULL`;
  await owner.lesson.deleteMany({ where: ws });
  await owner.$executeRaw`DELETE FROM "Recurrence" WHERE "workspaceId" = ANY(${workspaceIds}) AND "splitFromId" IS NOT NULL`;
  await owner.recurrence.deleteMany({ where: ws });
  await owner.holiday.deleteMany({ where: ws });
  await owner.studentTagLink.deleteMany({ where: ws });
  await owner.studentTag.deleteMany({ where: ws });
  await owner.studentNote.deleteMany({ where: ws });
  await owner.membershipRequest.deleteMany({ where: ws });
  await owner.$executeRaw`DELETE FROM "MembershipChange" WHERE "workspaceId" = ANY(${workspaceIds}) AND "correctsId" IS NOT NULL`;
}

/** Lớp ACTIVE tối thiểu (kèm khóa học) trong workspace của giáo viên. */
export async function m03Class(
  owner: Owner,
  input: {
    workspaceId: string;
    teacherId: string;
    tag: string;
    capacity?: number;
    mode?: "ONLINE" | "IN_PERSON";
    timezone?: string;
    meetingUrl?: string;
  },
) {
  const course = await owner.course.create({
    data: {
      workspaceId: input.workspaceId,
      code: `KH${input.tag}`,
      name: `Khóa ${input.tag}`,
      normalizedName: `khóa ${input.tag}`.toLowerCase(),
      searchText: `khoa ${input.tag}`.toLowerCase(),
      createdById: input.teacherId,
    },
  });
  const mode = input.mode ?? "ONLINE";
  const link =
    mode === "ONLINE" && input.meetingUrl
      ? encryptField(input.meetingUrl)
      : null;
  return owner.classroom.create({
    data: {
      workspaceId: input.workspaceId,
      courseId: course.id,
      code: `L${input.tag}`,
      name: `Lớp ${input.tag}`,
      normalizedName: `lớp ${input.tag}`.toLowerCase(),
      searchText: `lop ${input.tag}`.toLowerCase(),
      capacity: input.capacity ?? 20,
      mode,
      meetingUrlCipher: link?.cipher,
      meetingUrlKeyVer: link?.keyVersion,
      timezone: input.timezone ?? "Asia/Ho_Chi_Minh",
      status: "ACTIVE",
      createdById: input.teacherId,
    },
  });
}

let phoneSeq = 0;

/** Tài khoản học viên + hồ sơ học viên trong workspace. */
export async function m03Student(
  owner: Owner,
  input: { workspaceId: string; suffix: string; name: string; code: string },
) {
  const user = await owner.user.create({
    data: {
      id: `it-m03-${input.name}-${input.suffix}`,
      name: `Học viên ${input.name}`,
      email: `e2e-m03-${input.name}-${input.suffix}@example.invalid`,
      role: "STUDENT",
      status: "ACTIVE",
      emailVerified: true,
      phoneE164: `+847${String(Date.now()).slice(-5)}${String(phoneSeq++).padStart(3, "0")}`,
    },
  });
  const student = await owner.workspaceStudent.create({
    data: {
      workspaceId: input.workspaceId,
      userId: user.id,
      code: input.code,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
    },
  });
  return { user, student };
}

/**
 * Membership với lịch sử thay đổi đầy đủ. `history` là các bước sau khi vào
 * lớp; trạng thái hiện tại = bước cuối.
 */
export async function m03Membership(
  owner: Owner,
  input: {
    workspaceId: string;
    classId: string;
    studentId: string;
    joinedAt: Date;
    history?: Array<{ toStatus: MembershipStatus; at: Date; source?: string }>;
  },
) {
  const history = input.history ?? [];
  const last = history[history.length - 1];
  const status = last?.toStatus ?? "ACTIVE";
  const ended = ["WITHDRAWN", "TRANSFERRED", "COMPLETED"].includes(status);
  const membership = await owner.membership.create({
    data: {
      workspaceId: input.workspaceId,
      classId: input.classId,
      studentId: input.studentId,
      status,
      joinedAt: input.joinedAt,
      endedAt: ended ? last!.at : null,
      pausedSince: status === "PAUSED" ? last!.at : null,
    },
  });
  let from: MembershipStatus = "ACTIVE";
  await owner.membershipChange.create({
    data: {
      workspaceId: input.workspaceId,
      membershipId: membership.id,
      toStatus: "ACTIVE",
      source: "TEACHER_ADDED",
      effectiveAt: input.joinedAt,
      recordedAt: input.joinedAt,
    },
  });
  for (const step of history) {
    await owner.membershipChange.create({
      data: {
        workspaceId: input.workspaceId,
        membershipId: membership.id,
        fromStatus: from,
        toStatus: step.toStatus,
        source:
          step.source ??
          (step.toStatus === "PAUSED"
            ? "TEACHER_PAUSE"
            : step.toStatus === "WITHDRAWN"
              ? "TEACHER_WITHDRAW"
              : step.toStatus === "COMPLETED"
                ? "CLASS_COMPLETION"
                : "TEACHER_RETURN"),
        effectiveAt: step.at,
        recordedAt: step.at,
      },
    });
    from = step.toStatus;
  }
  return membership;
}

/** Buổi học; mã cấp từ Classroom.nextLessonSeq như service. */
export async function m03Lesson(
  owner: Owner,
  input: {
    workspaceId: string;
    classId: string;
    teacherId: string;
    startsAt: Date;
    minutes?: number;
    status?: "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED";
    mode?: "ONLINE" | "IN_PERSON";
    meetingUrl?: string;
    timezone?: string;
  },
) {
  const [row] = await owner.$queryRaw<Array<{ seq: number }>>`
    UPDATE "Classroom" SET "nextLessonSeq" = "nextLessonSeq" + 1
    WHERE id = ${input.classId} RETURNING "nextLessonSeq" - 1 AS seq`;
  const status = input.status ?? "SCHEDULED";
  const endsAt = new Date(
    input.startsAt.getTime() + (input.minutes ?? 90) * 60_000,
  );
  const mode = input.mode ?? "ONLINE";
  const link =
    mode === "ONLINE" && input.meetingUrl
      ? encryptField(input.meetingUrl)
      : null;
  return owner.lesson.create({
    data: {
      workspaceId: input.workspaceId,
      classId: input.classId,
      code: formatLessonCode(row!.seq),
      startsAt: input.startsAt,
      endsAt,
      timezone: input.timezone ?? "Asia/Ho_Chi_Minh",
      localOrigin: {
        localDate: "2026-01-01",
        startLocal: "19:00",
        endLocal: "20:30",
      },
      mode,
      meetingUrlCipher: link?.cipher,
      meetingUrlKeyVer: link?.keyVersion,
      status,
      publishedAt: status === "DRAFT" ? null : input.startsAt,
      cancelledAt: status === "CANCELLED" ? input.startsAt : null,
      cancelReason: status === "CANCELLED" ? "Thử nghiệm" : null,
      completedAt: status === "COMPLETED" ? endsAt : null,
      createdById: input.teacherId,
    },
  });
}
