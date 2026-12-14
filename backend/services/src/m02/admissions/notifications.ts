/**
 * Thông báo web tối thiểu (Q07, thiết kế 5.7): chuông trong khung cổng giáo
 * viên/học viên. Chỉ chủ sở hữu đọc/đánh dấu (RLS `notification_owner*`).
 * Mở thông báo luôn kiểm tra lại quyền với đối tượng (NOTIFY-005): thông báo
 * chỉ là con trỏ, không cấp quyền.
 */
import { z } from "zod";
import {
  actorTransaction,
  studentTransaction,
  type Prisma,
} from "@qllh/database";
import { DomainError, M02_LIMITS } from "@qllh/domain";
import { memberAssignment } from "../../m05/shared/member-access";
import { teacherTransaction } from "../shared/context";

export type NotificationActor = {
  id: string;
  role: "TEACHER" | "STUDENT";
  /** Bắt buộc với học viên: RLS lời mời so theo email tài khoản. */
  email?: string;
  requestId: string;
};

const listSchema = z.object({
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(M02_LIMITS.pageSizeMax).optional(),
});

const readSchema = z.union([
  z.object({ id: z.string().min(1).max(191) }).strict(),
  z.object({ ids: z.array(z.string().min(1).max(191)).min(1).max(100) }),
  z.object({ all: z.literal(true) }),
]);

type Cursor = { createdAt: string; id: string };

function encodeCursor(row: { createdAt: Date; id: string }) {
  return Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
  ).toString("base64url");
}

function decodeCursor(value?: string): Cursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as Cursor;
    if (
      typeof parsed.id !== "string" ||
      Number.isNaN(Date.parse(parsed.createdAt))
    )
      throw new Error("bad cursor");
    return parsed;
  } catch {
    throw new DomainError("INVALID_CURSOR", undefined, 400);
  }
}

/** Đọc dưới quyền chính người dùng: RLS chỉ trả thông báo của họ. */
function own<T>(
  actor: NotificationActor,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return actorTransaction(
    { id: actor.id, role: actor.role, requestId: actor.requestId },
    work,
  );
}

/** Tên lớp đọc dưới quyền người xem; lớp ngoài quyền thì không có tên. */
async function classNames(actor: NotificationActor, classIds: string[]) {
  if (!classIds.length) return new Map<string, string>();
  const query = (tx: Prisma.TransactionClient) =>
    tx.classroom.findMany({
      where: { id: { in: classIds } },
      select: { id: true, name: true },
    });
  const rows =
    actor.role === "TEACHER"
      ? await teacherTransaction(actor, { write: false }, ({ tx }) => query(tx))
      : await studentTransaction(
          { id: actor.id, role: "STUDENT", email: actor.email ?? "" },
          query,
        );
  return new Map(rows.map((row) => [row.id, row.name]));
}

export async function listNotifications(
  actor: NotificationActor,
  rawInput: unknown,
) {
  const input = listSchema.parse(rawInput ?? {});
  const limit = input.limit ?? M02_LIMITS.pageSizeDefault;
  const cursor = decodeCursor(input.cursor);
  const { rows, unread } = await own(actor, async (tx) => {
    const where: Prisma.NotificationWhereInput = { userId: actor.id };
    const page = await tx.notification.findMany({
      where: cursor
        ? {
            ...where,
            OR: [
              { createdAt: { lt: new Date(cursor.createdAt) } },
              { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
            ],
          }
        : where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      select: {
        id: true,
        category: true,
        kind: true,
        params: true,
        readAt: true,
        createdAt: true,
      },
    });
    const count = await tx.notification.count({
      where: { ...where, readAt: null },
    });
    return { rows: page, unread: count };
  });
  const items = rows.slice(0, limit);
  const params = (row: (typeof items)[number]) =>
    (row.params ?? {}) as Record<string, unknown>;
  const names = await classNames(actor, [
    ...new Set(
      items
        .map((row) => params(row).classId)
        .filter((value): value is string => typeof value === "string"),
    ),
  ]);
  return {
    items: items.map((row) => {
      const values = params(row);
      const classId = typeof values.classId === "string" ? values.classId : "";
      return {
        id: row.id,
        category: row.category,
        kind: row.kind,
        // Chỉ trả tham số hiển thị; không id kỹ thuật của đối tượng.
        params: {
          className: names.get(classId) ?? null,
          count: typeof values.count === "number" ? values.count : null,
          // M03: giờ bắt đầu buổi (ISO) để hiển thị theo múi giờ người xem.
          startsAt:
            typeof values.startsAt === "string" ? values.startsAt : null,
          // M04: mã buổi (B003); M05: mã bài tập — không phải id kỹ thuật.
          code: typeof values.code === "string" ? values.code : null,
        },
        readAt: row.readAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      };
    }),
    unread,
    nextCursor: rows.length > limit ? encodeCursor(items.at(-1)!) : null,
  };
}

/** M03: thông báo báo vắng/điểm danh mở đúng tab trong trang lớp của học viên. */
function memberTab(kind: string) {
  if (kind.startsWith("absence_")) return "?tab=bao-vang";
  if (kind.startsWith("attendance_") || kind.startsWith("dispute_"))
    return "?tab=chuyen-can";
  // ADR 0013: nhận xét theo buổi.
  if (kind.startsWith("lesson_feedback_")) return "?tab=nhan-xet";
  // M05: nhận nhiều bài khi vào lớp.
  if (kind.startsWith("assignment_")) return "?tab=bai-tap";
  return "";
}

/**
 * M04: thông báo tài liệu mở tab Chương trình của lớp (ADR 0013 Q09: tab Tài
 * liệu gộp vào Chương trình; link cũ `?tab=tai-lieu` vẫn chuyển hướng).
 */
function m04MemberTab(kind: string) {
  if (kind === "document_shared") return "?tab=chuong-trinh";
  return null;
}

/**
 * M05 (thiết kế 12.2, 12.3, 12.5): mọi thông báo bài tập trỏ tới bài
 * (`Assignment`); đề nghị xem lại của giáo viên trỏ tới lần nộp
 * (`SubmissionAttempt`). Giữ khớp `frontend/src/features/m05/shared/links.ts`.
 */
const teacherAssignmentHref = (id: string, kind: string) =>
  `/giaovien/bai-tap/${encodeURIComponent(id)}${kind === "submission_received" ? "?tab=bai-nop" : ""}`;
const memberAssignmentHref = (id: string, kind: string) =>
  `/hocvien/bai-tap/${encodeURIComponent(id)}${kind.startsWith("grade_") ? "#ket-qua" : ""}`;

/** Đường dẫn mở đối tượng nếu người xem vẫn còn quyền; null nếu không. */
async function resolveTarget(
  actor: NotificationActor,
  target: {
    targetType: string;
    targetId: string;
    workspaceId: string | null;
    kind: string;
  },
): Promise<string | null> {
  if (actor.role === "TEACHER") {
    return teacherTransaction(
      actor,
      { write: false },
      async ({ tx, workspaceId }) => {
        if (target.workspaceId && target.workspaceId !== workspaceId)
          return null;
        const id = target.targetId;
        switch (target.targetType) {
          case "Workspace":
            return id === workspaceId ? "/giaovien/tuyen-sinh" : null;
          case "Application":
            return (await tx.application.findFirst({
              where: { id, workspaceId, status: { not: "UNVERIFIED" } },
              select: { id: true },
            }))
              ? "/giaovien/tuyen-sinh"
              : null;
          case "Invitation":
            return (await tx.invitation.findFirst({
              where: { id, workspaceId },
              select: { id: true },
            }))
              ? "/giaovien/tuyen-sinh?tab=invitations"
              : null;
          case "Classroom":
            return (await tx.classroom.findFirst({
              where: { id, workspaceId },
              select: { id: true },
            }))
              ? `/giaovien/lop-hoc/${encodeURIComponent(id)}`
              : null;
          // M03: buổi học → tab Lịch học của lớp; học viên → hồ sơ học viên.
          case "Lesson": {
            const lesson = await tx.lesson.findFirst({
              where: { id, workspaceId },
              select: { classId: true },
            });
            return lesson
              ? `/giaovien/lop-hoc/${encodeURIComponent(lesson.classId)}?tab=lich-hoc`
              : null;
          }
          // Nhắc điểm danh → chế độ "Buổi" của tab Điểm danh (ADR 0013, luồng chuẩn).
          case "LessonAttendance": {
            const lesson = await tx.lesson.findFirst({
              where: { id, workspaceId },
              select: { classId: true },
            });
            return lesson
              ? `/giaovien/lop-hoc/${encodeURIComponent(lesson.classId)}?tab=diem-danh&buoi=${encodeURIComponent(id)}`
              : null;
          }
          case "Membership": {
            const membership = await tx.membership.findFirst({
              where: { id, workspaceId },
              select: { studentId: true },
            });
            return membership
              ? `/giaovien/hoc-vien/${encodeURIComponent(membership.studentId)}`
              : null;
          }
          case "MembershipRequest":
            return (await tx.membershipRequest.findFirst({
              where: { id, workspaceId },
              select: { id: true },
            }))
              ? "/giaovien/hoc-vien?tab=yeu-cau"
              : null;
          // M03: báo vắng/đối soát → tab tương ứng của màn Điểm danh.
          case "AbsenceRequest":
            return (await tx.absenceRequest.findFirst({
              where: { id, workspaceId },
              select: { id: true },
            }))
              ? "/giaovien/diem-danh?tab=bao-vang"
              : null;
          case "AttendanceDispute":
            return (await tx.attendanceDispute.findFirst({
              where: { id, workspaceId },
              select: { id: true },
            }))
              ? "/giaovien/diem-danh?tab=doi-soat"
              : null;
          // M04: tệp bị từ chối → tài liệu chứa tệp đó.
          case "MediaAsset": {
            const version = await tx.documentVersion.findFirst({
              where: { workspaceId, assetId: id },
              select: {
                document: {
                  select: { id: true, trashedAt: true, purgedAt: true },
                },
              },
            });
            const document = version?.document;
            if (document && !document.trashedAt && !document.purgedAt)
              return `/giaovien/tai-lieu/${encodeURIComponent(document.id)}`;
            return "/giaovien/tai-lieu";
          }
          // M04: cảnh báo dung lượng → Kho tài liệu.
          case "WorkspaceStorage":
            return id === workspaceId ? "/giaovien/tai-lieu" : null;
          // M05: bài tập → trang bài; đề nghị xem lại → màn chấm của lần nộp.
          case "Assignment":
            return (await tx.assignment.findFirst({
              where: { id, workspaceId, trashedAt: null },
              select: { id: true },
            }))
              ? teacherAssignmentHref(id, target.kind)
              : null;
          case "SubmissionAttempt":
            return (await tx.submissionAttempt.findFirst({
              where: {
                id,
                workspaceId,
                state: { not: "DRAFT" },
                submission: { target: { assignment: { trashedAt: null } } },
              },
              select: { id: true },
            }))
              ? `/giaovien/cham-bai/${encodeURIComponent(id)}`
              : null;
          // Tích hợp Google cần kết nối lại → thẻ Tích hợp của workspace.
          case "WorkspaceIntegration":
            return id === workspaceId
              ? "/giaovien/workspace?tab=integrations"
              : null;
          default:
            return null;
        }
      },
    );
  }
  return studentTransaction(
    { id: actor.id, role: "STUDENT", email: actor.email ?? "" },
    async (tx) => {
      const id = target.targetId;
      switch (target.targetType) {
        case "Application":
          return (await tx.application.findFirst({
            where: { id },
            select: { id: true },
          }))
            ? "/hocvien/lop-hoc#don-dang-ky"
            : null;
        case "Invitation":
          return (await tx.invitation.findFirst({
            where: { id },
            select: { id: true },
          }))
            ? "/hocvien/lop-hoc"
            : null;
        case "Classroom": {
          // Chỉ học viên còn membership mới mở được lớp.
          const tab = m04MemberTab(target.kind);
          const membership = await tx.membership.findFirst({
            where: { classId: id },
            select: { id: true },
            orderBy: [{ joinedAt: "desc" }, { id: "asc" }],
          });
          if (!membership) return null;
          // M04: tab tự đọc qua projection nên quyền được kiểm lại khi mở.
          return tab
            ? `/hocvien/lop-hoc/${encodeURIComponent(membership.id)}${tab}`
            : "/hocvien/lop-hoc";
        }
        // M03: không đọc bảng Lesson (M03-D08) — mở Lịch học; trang lịch tự
        // lọc buổi theo quyền qua hàm projection.
        case "Lesson":
          return "/hocvien/lich-hoc";
        case "Membership":
          return (await tx.membership.findFirst({
            where: { id },
            select: { id: true },
          }))
            ? `/hocvien/lop-hoc/${encodeURIComponent(id)}${memberTab(target.kind)}`
            : null;
        // M05: không đọc bảng Assignment (M05-D11) — hỏi projection; bài đã thu
        // hồi hoặc không còn được giao thì về danh sách.
        case "Assignment":
          return (await memberAssignment(tx, id))
            ? memberAssignmentHref(id, target.kind)
            : "/hocvien/bai-tap";
        default:
          return null;
      }
    },
  );
}

/**
 * `{ id }`: mở một thông báo — đánh dấu đã đọc rồi kiểm tra lại quyền, trả
 * `href` hoặc null. `{ ids }`/`{ all: true }`: chỉ đánh dấu đã đọc.
 */
export async function readNotifications(
  actor: NotificationActor,
  rawInput: unknown,
) {
  const input = readSchema.parse(rawInput ?? {});
  if ("id" in input) {
    const row = await own(actor, async (tx) => {
      const found = await tx.notification.findFirst({
        where: { id: input.id, userId: actor.id },
        select: {
          id: true,
          targetType: true,
          targetId: true,
          workspaceId: true,
          kind: true,
          readAt: true,
        },
      });
      if (found && !found.readAt)
        await tx.notification.updateMany({
          where: { id: found.id, userId: actor.id, readAt: null },
          data: { readAt: new Date() },
        });
      return found;
    });
    // Thông báo của người khác trông như không tồn tại.
    if (!row) throw new DomainError("NOT_FOUND", undefined, 404);
    return {
      updated: row.readAt ? 0 : 1,
      href: await resolveTarget(actor, row),
    };
  }
  const updated = await own(actor, (tx) =>
    tx.notification.updateMany({
      where: {
        userId: actor.id,
        readAt: null,
        ...("ids" in input ? { id: { in: input.ids } } : {}),
      },
      data: { readAt: new Date() },
    }),
  );
  return { updated: updated.count, href: null };
}
