/**
 * Trạng thái công bố cho màn giáo viên. Danh sách buổi chạy MỘT câu SQL cho cả
 * lớp và không tải chữ giáo án: "có sửa đổi chưa công bố" so mã băm ngay ở DB.
 */
import {
  programPublicContent,
  programReleaseIssue,
  type ProgramPublicContent,
  type ProgramReleaseMode,
  type ProgramReleaseStatus,
  type ProgramVisibility,
} from "@qllh/domain";
import { programContentHash } from "./content";
import { loadPublicationStates, type Tx } from "./store";

export type ProgramPublicationSummary = {
  visibility: ProgramVisibility;
  version: number;
  publishedAt: Date | null;
  revisionNo: number | null;
  hasUnpublishedChanges: boolean;
  pending: {
    mode: ProgramReleaseMode;
    offsetMinutes: number | null;
    dueAt: Date | null;
    revisionNo: number;
    frozenAt: Date;
    differsFromDraft: boolean;
  } | null;
  /** Lịch gần nhất bị hệ thống hủy hoặc lỗi, chưa được công bố lại. */
  issue: {
    status: ProgramReleaseStatus;
    reasonCode: string | null;
    at: Date;
  } | null;
};

type SummaryRow = {
  lessonId: string;
  planTitle: string | null;
  steps: unknown;
  planVersion: number | null;
  planUpdatedAt: Date | null;
  hasText: boolean;
  hasPublicText: boolean;
  draftHash: string | null;
  visibility: ProgramVisibility | null;
  version: number | null;
  publishedAt: Date | null;
  revisionNo: number | null;
  revisionHash: string | null;
  pendingMode: ProgramReleaseMode | null;
  pendingOffset: number | null;
  pendingDueAt: Date | null;
  pendingRevisionNo: number | null;
  pendingHash: string | null;
  pendingFrozenAt: Date | null;
  lastStatus: ProgramReleaseStatus | null;
  lastReason: string | null;
  lastFinishedAt: Date | null;
};

export async function classProgramRows(
  tx: Tx,
  workspaceId: string,
  classId: string,
) {
  const rows = await tx.$queryRaw<SummaryRow[]>`
    SELECT l.id AS "lessonId", d.title AS "planTitle", d.steps, d.version AS "planVersion",
      d."updatedAt" AS "planUpdatedAt",
      COALESCE(m04_public_text(d.title || d.objectives || d.content || d.preparation || d."studentNotes" || d."teacherNote") <> '', false) AS "hasText",
      COALESCE(m04_public_text(d.title || d.objectives || d.content || d.preparation || d."studentNotes") <> '', false) AS "hasPublicText",
      CASE WHEN r.id IS NOT NULL OR q.id IS NOT NULL THEN
        m04_public_hash(COALESCE(d.title, ''), COALESCE(d.objectives, ''), COALESCE(d.content, ''),
          COALESCE(d.preparation, ''), COALESCE(d."studentNotes", '')) END AS "draftHash",
      p.visibility, p.version, p."publishedAt", r."revisionNo", r."contentHash" AS "revisionHash",
      q.mode AS "pendingMode", q."offsetMinutes" AS "pendingOffset", q."dueAt" AS "pendingDueAt",
      qr."revisionNo" AS "pendingRevisionNo", qr."contentHash" AS "pendingHash", q."createdAt" AS "pendingFrozenAt",
      last.status AS "lastStatus", last."reasonCode" AS "lastReason", last."finishedAt" AS "lastFinishedAt"
    FROM "Lesson" l
    LEFT JOIN "LessonPlan" d ON d."workspaceId" = l."workspaceId" AND d."lessonId" = l.id
    LEFT JOIN "LessonPlanPublication" p ON p."workspaceId" = l."workspaceId" AND p."lessonId" = l.id
    LEFT JOIN "LessonPlanPublicRevision" r ON r."workspaceId" = p."workspaceId" AND r."lessonId" = p."lessonId" AND r.id = p."currentRevisionId"
    LEFT JOIN "LessonPlanRelease" q ON q."workspaceId" = l."workspaceId" AND q."lessonId" = l.id AND q.status = 'PENDING'
    LEFT JOIN "LessonPlanPublicRevision" qr ON qr."workspaceId" = q."workspaceId" AND qr."lessonId" = q."lessonId" AND qr.id = q."revisionId"
    LEFT JOIN LATERAL (
      SELECT e.status, e."reasonCode", e."finishedAt" FROM "LessonPlanRelease" e
      WHERE p."lessonId" IS NOT NULL AND q.id IS NULL AND e."workspaceId" = l."workspaceId" AND e."lessonId" = l.id
      ORDER BY e."createdAt" DESC, e.id DESC LIMIT 1
    ) last ON true
    WHERE l."workspaceId" = ${workspaceId} AND l."classId" = ${classId}`;
  return new Map(
    rows.map((row) => [row.lessonId, { ...row, publication: fromRow(row) }]),
  );
}

function fromRow(row: SummaryRow): ProgramPublicationSummary {
  return {
    visibility: row.visibility ?? "NEVER",
    version: row.version ?? 0,
    publishedAt: row.publishedAt,
    revisionNo: row.revisionNo,
    hasUnpublishedChanges:
      row.revisionHash !== null && row.revisionHash !== row.draftHash,
    pending: row.pendingMode
      ? {
          mode: row.pendingMode,
          offsetMinutes: row.pendingOffset,
          dueAt: row.pendingDueAt,
          revisionNo: row.pendingRevisionNo!,
          frozenAt: row.pendingFrozenAt!,
          differsFromDraft: row.pendingHash !== row.draftHash,
        }
      : null,
    issue: issueOf(
      row.lastStatus
        ? {
            status: row.lastStatus,
            reasonCode: row.lastReason,
            finishedAt: row.lastFinishedAt,
          }
        : null,
      row.publishedAt,
    ),
  };
}

function issueOf(
  last: {
    status: ProgramReleaseStatus;
    reasonCode: string | null;
    finishedAt: Date | null;
  } | null,
  publishedAt: Date | null,
) {
  return last && programReleaseIssue(last, publishedAt)
    ? {
        status: last.status,
        reasonCode: last.reasonCode,
        at: last.finishedAt!,
      }
    : null;
}

/** Một buổi: tóm tắt + nội dung bản đang công bố và bản đang hẹn. */
export async function lessonPublicationDetail(
  tx: Tx,
  workspaceId: string,
  lessonId: string,
  draft: ProgramPublicContent,
) {
  const state = (await loadPublicationStates(tx, workspaceId, [lessonId])).get(
    lessonId,
  )!;
  const { publication, pending } = state;
  const last = pending
    ? null
    : await tx.lessonPlanRelease.findFirst({
        where: { workspaceId, lessonId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { status: true, reasonCode: true, finishedAt: true },
      });
  const draftHash = programContentHash(draft);
  const current = publication?.currentRevision ?? null;
  const summary: ProgramPublicationSummary = {
    visibility: publication?.visibility ?? "NEVER",
    version: publication?.version ?? 0,
    publishedAt: publication?.publishedAt ?? null,
    revisionNo: current?.revisionNo ?? null,
    hasUnpublishedChanges:
      current !== null && current.contentHash !== draftHash,
    pending: pending
      ? {
          mode: pending.mode,
          offsetMinutes: pending.offsetMinutes,
          dueAt: pending.dueAt,
          revisionNo: pending.revision.revisionNo,
          frozenAt: pending.createdAt,
          differsFromDraft: pending.revision.contentHash !== draftHash,
        }
      : null,
    issue: issueOf(last, publication?.publishedAt ?? null),
  };
  return {
    ...summary,
    currentContent: current ? programPublicContent(current) : null,
    pendingContent: pending ? programPublicContent(pending.revision) : null,
  };
}
