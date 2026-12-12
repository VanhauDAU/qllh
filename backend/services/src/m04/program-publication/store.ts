/**
 * Đọc/ghi con trỏ công bố và lịch chờ (ADR 0015). Mọi hàm ghi ở đây giả định
 * người gọi ĐÃ khóa theo thứ tự chung M02/M03: Workspace → Classroom →
 * Lesson theo ID (`lockClass`, `lockLessons`), nên không tự khóa thêm.
 *
 * `version` của con trỏ tăng ở mọi thay đổi bản hiện hành, hiện/ẩn hoặc lịch
 * chờ — kể cả do worker và vòng đời buổi/lớp — để bản xem trước cũ bị từ chối.
 */
import { Prisma } from "@qllh/database";
import {
  M04_EVENTS,
  programPublicContent,
  type M04Event,
  type ProgramPublicContent,
  type ProgramReleaseReason,
  type ProgramReleaseTiming,
  type ProgramVisibility,
} from "@qllh/domain";
import { writeAudit } from "../../m01/shared";
import { programContentHash, publicContentSelect } from "./content";

export type Tx = Prisma.TransactionClient;

/** Người thực hiện; `null` = hệ thống (worker, vòng đời). */
export type ProgramActor = { id: string | null; requestId: string };

const releaseInclude = {
  revision: {
    select: {
      id: true,
      revisionNo: true,
      contentHash: true,
      createdAt: true,
      ...publicContentSelect,
    },
  },
} satisfies Prisma.LessonPlanReleaseInclude;
export type PendingRelease = Prisma.LessonPlanReleaseGetPayload<{
  include: typeof releaseInclude;
}>;

const publicationInclude = {
  currentRevision: {
    select: {
      id: true,
      revisionNo: true,
      contentHash: true,
      createdAt: true,
      ...publicContentSelect,
    },
  },
} satisfies Prisma.LessonPlanPublicationInclude;
export type Publication = Prisma.LessonPlanPublicationGetPayload<{
  include: typeof publicationInclude;
}>;

export type PublicationState = {
  publication: Publication | null;
  pending: PendingRelease | null;
};

export async function loadPublicationStates(
  tx: Tx,
  workspaceId: string,
  lessonIds: readonly string[],
) {
  const where = { workspaceId, lessonId: { in: [...lessonIds] } };
  const [publications, pendings] = await Promise.all([
    tx.lessonPlanPublication.findMany({ where, include: publicationInclude }),
    tx.lessonPlanRelease.findMany({
      where: { ...where, status: "PENDING" },
      include: releaseInclude,
    }),
  ]);
  const states = new Map<string, PublicationState>();
  for (const id of lessonIds)
    states.set(id, { publication: null, pending: null });
  for (const row of publications) states.get(row.lessonId)!.publication = row;
  for (const row of pendings) states.get(row.lessonId)!.pending = row;
  return states;
}

/**
 * Điều học viên nhìn thấy ở một buổi, rút gọn thành chuỗi để biết một thay đổi
 * có ảnh hưởng tới họ không: đang mở thì lịch cập nhật không tính (EX61).
 */
export function memberViewKey(state: {
  visibility: ProgramVisibility;
  currentRevisionId: string | null;
  pending: { mode: string; dueAt: Date | null } | null;
}) {
  if (state.visibility === "VISIBLE") return `open:${state.currentRevisionId}`;
  if (state.pending)
    return `pending:${state.pending.dueAt?.toISOString() ?? "completion"}`;
  return "locked";
}

export function stateKey(state: PublicationState) {
  return memberViewKey({
    visibility: state.publication?.visibility ?? "NEVER",
    currentRevisionId: state.publication?.currentRevisionId ?? null,
    pending: state.pending,
  });
}

/** Bảo đảm có dòng con trỏ rồi tăng version cùng các thay đổi kèm theo. */
export async function updatePublication(
  tx: Tx,
  input: {
    workspaceId: string;
    lessonId: string;
    actorId: string | null;
    data?: {
      visibility?: ProgramVisibility;
      currentRevisionId?: string;
      publishedAt?: Date;
      lastRevisionNo?: number;
    };
  },
) {
  const { workspaceId, lessonId, actorId, data = {} } = input;
  // Người gọi đang giữ khóa hàng Lesson nên đọc rồi ghi là an toàn. Không dùng
  // upsert: PostgreSQL kiểm CHECK trên dòng INSERT trước khi thấy trùng khóa,
  // nên lệnh chỉ đổi `visibility` sang HIDDEN sẽ bị từ chối oan.
  const existing = await tx.lessonPlanPublication.findFirst({
    where: { workspaceId, lessonId },
    select: { lessonId: true },
  });
  return existing
    ? tx.lessonPlanPublication.update({
        where: { lessonId },
        data: { ...data, updatedById: actorId, version: { increment: 1 } },
      })
    : tx.lessonPlanPublication.create({
        data: {
          workspaceId,
          lessonId,
          updatedById: actorId,
          version: 1,
          ...data,
        },
      });
}

/**
 * Chốt nội dung thành bản bất biến. Nội dung trùng bản mới nhất (ví dụ công bố
 * ngay đúng bản đang hẹn) thì dùng lại bản đó, không tạo bản trùng.
 */
export async function ensureRevision(
  tx: Tx,
  input: {
    workspaceId: string;
    lessonId: string;
    draft: ProgramPublicContent & { version: number };
    origin: "MANUAL" | "SCHEDULED";
    actorId: string;
  },
) {
  const { workspaceId, lessonId, draft, origin, actorId } = input;
  const content = programPublicContent(draft);
  const contentHash = programContentHash(content);
  const latest = await tx.lessonPlanPublicRevision.findFirst({
    where: { workspaceId, lessonId },
    orderBy: { revisionNo: "desc" },
    select: { id: true, revisionNo: true, contentHash: true },
  });
  if (latest?.contentHash === contentHash) return latest;
  return tx.lessonPlanPublicRevision.create({
    data: {
      workspaceId,
      lessonId,
      revisionNo: (latest?.revisionNo ?? 0) + 1,
      sourceDraftVersion: draft.version,
      ...content,
      contentHash,
      origin,
      createdById: actorId,
    },
    select: { id: true, revisionNo: true, contentHash: true },
  });
}

export function createRelease(
  tx: Tx,
  input: {
    workspaceId: string;
    lessonId: string;
    revisionId: string;
    timing: ProgramReleaseTiming;
    dueAt: Date | null;
    actorId: string;
    now: Date;
  },
) {
  return tx.lessonPlanRelease.create({
    data: {
      workspaceId: input.workspaceId,
      lessonId: input.lessonId,
      revisionId: input.revisionId,
      mode: input.timing.mode,
      offsetMinutes: input.timing.offsetMinutes ?? null,
      fixedAt: input.timing.fixedAt ?? null,
      dueAt: input.dueAt,
      requestedById: input.actorId,
      nextAttemptAt: input.now,
    },
  });
}

/** Kết thúc một lịch chờ. Trả false khi nó không còn PENDING. */
export async function finishRelease(
  tx: Tx,
  input: {
    workspaceId: string;
    releaseId: string;
    status: "PUBLISHED" | "CANCELLED" | "SUPERSEDED" | "FAILED";
    reasonCode?: ProgramReleaseReason;
    now: Date;
    data?: Prisma.LessonPlanReleaseUpdateManyMutationInput;
  },
) {
  const updated = await tx.lessonPlanRelease.updateMany({
    where: {
      workspaceId: input.workspaceId,
      id: input.releaseId,
      status: "PENDING",
    },
    data: {
      ...input.data,
      status: input.status,
      reasonCode: input.reasonCode ?? null,
      finishedAt: input.now,
    },
  });
  return updated.count === 1;
}

/** Ghi một dòng lịch sử công bố (chỉ định danh, số bản, mốc, lý do). */
export function auditProgram(
  tx: Tx,
  input: {
    actor: ProgramActor;
    workspaceId: string;
    lessonId: string;
    event: M04Event;
    after: Record<string, unknown>;
  },
) {
  return writeAudit(tx, {
    actorId: input.actor.id ?? undefined,
    action: input.event,
    targetType: "LessonPlanPublication",
    targetId: input.lessonId,
    workspaceId: input.workspaceId,
    after: input.after,
    requestId: input.actor.requestId,
  });
}

export function releaseAudit(release: PendingRelease) {
  return {
    releaseId: release.id,
    revisionId: release.revisionId,
    revisionNo: release.revision.revisionNo,
    mode: release.mode,
    offsetMinutes: release.offsetMinutes,
    dueAt: release.dueAt?.toISOString() ?? null,
  };
}

/**
 * Hệ thống hủy lịch chờ của các buổi (buổi hủy, lớp kết thúc…). Giữ nguyên bản
 * đang công bố. Trả số lịch đã hủy.
 */
export async function cancelPendingReleases(
  tx: Tx,
  input: {
    actor: ProgramActor;
    workspaceId: string;
    where: Prisma.LessonPlanReleaseWhereInput;
    reasonCode: ProgramReleaseReason;
    now: Date;
  },
) {
  const rows = await tx.lessonPlanRelease.findMany({
    where: {
      ...input.where,
      workspaceId: input.workspaceId,
      status: "PENDING",
    },
    include: releaseInclude,
    orderBy: { lessonId: "asc" },
  });
  let count = 0;
  for (const row of rows) {
    const finished = await finishRelease(tx, {
      workspaceId: input.workspaceId,
      releaseId: row.id,
      status: "CANCELLED",
      reasonCode: input.reasonCode,
      now: input.now,
    });
    if (!finished) continue;
    count += 1;
    const publication = await updatePublication(tx, {
      workspaceId: input.workspaceId,
      lessonId: row.lessonId,
      actorId: input.actor.id,
    });
    await auditProgram(tx, {
      actor: input.actor,
      workspaceId: input.workspaceId,
      lessonId: row.lessonId,
      event: M04_EVENTS.programPendingCancelled,
      after: {
        ...releaseAudit(row),
        reasonCode: input.reasonCode,
        publicationVersion: publication.version,
      },
    });
  }
  return count;
}

export { releaseInclude };
