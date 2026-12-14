/**
 * "Nơi dùng" của phiên bản (thiết kế 8.6, 8.9, `DOCUMENT-055`): chia sẻ còn
 * hiệu lực theo lớp, buổi đang gắn, đề bài tập đang dùng (M05, F-03). Dùng cho tab
 * "Chia sẻ và nơi dùng", chặn thùng rác (`DOCUMENT_IN_USE`) và bỏ phiên bản
 * (`VERSION_IN_USE`).
 */
import { shareState, type ShareState } from "@qllh/domain";
import { dbNow } from "../shared";
import type { Scope } from "./common";

export type ShareUsage = {
  id: string;
  versionId: string;
  classId: string;
  classCode: string;
  className: string;
  classStatus: string;
  state: ShareState;
  title: string | null;
  description: string | null;
  allowDownload: boolean;
  startsAt: Date;
  expiresAt: Date | null;
  revokedAt: Date | null;
  revokeReason: string | null;
  version: number;
};

export type LessonUsage = {
  id: string;
  lessonId: string;
  lessonCode: string;
  lessonTitle: string | null;
  lessonStartsAt: Date;
  lessonStatus: string;
  classId: string;
  classCode: string;
  className: string;
  versionId: string;
  shareId: string | null;
  pending: boolean;
};

/** Bài tập đã giao mà đề (bản hiện hành hoặc bản đã có người nộp) dùng tệp. */
export type AssignmentUsage = {
  id: string;
  code: string;
  title: string;
  status: string;
  trashedAt: Date | null;
  classId: string;
  classCode: string;
  className: string;
  versionId: string;
};

export type VersionUsage = {
  shares: ShareUsage[];
  lessons: LessonUsage[];
  assignments: AssignmentUsage[];
};

/**
 * Bài nháp không tính: thiếu tệp thì không công bố được, giáo viên thấy ngay
 * trong trình soạn. Bài đã thu hồi chỉ còn giữ tệp khi có người đã nộp.
 */
async function assignmentUsage(
  { tx, workspaceId }: Scope,
  versionIds: string[],
): Promise<AssignmentUsage[]> {
  const assignment = {
    select: {
      id: true,
      code: true,
      status: true,
      trashedAt: true,
      classId: true,
      classroom: { select: { code: true, name: true } },
    },
  } as const;
  const pending = await tx.assignmentReleaseAttachment.findMany({
    where: {
      workspaceId,
      versionId: { in: versionIds },
      release: { status: "PENDING" },
    },
    select: {
      versionId: true,
      release: { select: { title: true, assignment } },
    },
  });
  const rows = await tx.assignmentAttachment.findMany({
    where: {
      workspaceId,
      versionId: { in: versionIds },
      revision: {
        is: {
          OR: [
            {
              currentOf: { is: { status: { in: ["PUBLISHED", "CLOSED"] } } },
            },
            { attempts: { some: {} } },
          ],
        },
      },
    },
    select: {
      versionId: true,
      revision: {
        select: {
          title: true,
          number: true,
          assignment,
        },
      },
    },
    orderBy: { revision: { number: "desc" } },
  });
  const seen = new Set<string>();
  return [
    ...rows,
    ...pending.map(({ versionId, release }) => ({
      versionId,
      revision: release,
    })),
  ].flatMap((row) => {
    const { assignment, title } = row.revision;
    const key = `${assignment.id}:${row.versionId}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [
      {
        id: assignment.id,
        code: assignment.code,
        title,
        status: assignment.status,
        trashedAt: assignment.trashedAt,
        classId: assignment.classId,
        classCode: assignment.classroom.code,
        className: assignment.classroom.name,
        versionId: row.versionId,
      },
    ];
  });
}

export async function versionUsage(
  { tx, workspaceId }: Scope,
  versionIds: readonly string[],
  options: { includeRevoked?: boolean } = {},
): Promise<VersionUsage> {
  const ids = [...new Set(versionIds)];
  if (!ids.length) return { shares: [], lessons: [], assignments: [] };
  const now = await dbNow(tx);
  const [shares, lessons, assignments] = await Promise.all([
    tx.documentShare.findMany({
      where: {
        workspaceId,
        versionId: { in: ids },
        ...(options.includeRevoked ? {} : { revokedAt: null }),
      },
      orderBy: { createdAt: "desc" },
      include: {
        classroom: { select: { code: true, name: true, status: true } },
      },
    }),
    tx.lessonDocument.findMany({
      where: { workspaceId, versionId: { in: ids }, removedAt: null },
      orderBy: { attachedAt: "asc" },
      include: {
        lesson: {
          select: {
            code: true,
            title: true,
            startsAt: true,
            status: true,
            classId: true,
            classroom: { select: { code: true, name: true } },
          },
        },
      },
    }),
    assignmentUsage({ tx, workspaceId }, ids),
  ]);
  return {
    assignments,
    shares: shares.map((share) => ({
      id: share.id,
      versionId: share.versionId,
      classId: share.classId,
      classCode: share.classroom.code,
      className: share.classroom.name,
      classStatus: share.classroom.status,
      state: shareState(share, now),
      title: share.title,
      description: share.description,
      allowDownload: share.allowDownload,
      startsAt: share.startsAt,
      expiresAt: share.expiresAt,
      revokedAt: share.revokedAt,
      revokeReason: share.revokeReason,
      version: share.version,
    })),
    lessons: lessons.map((row) => ({
      id: row.id,
      lessonId: row.lessonId,
      lessonCode: row.lesson.code,
      lessonTitle: row.lesson.title,
      lessonStartsAt: row.lesson.startsAt,
      lessonStatus: row.lesson.status,
      classId: row.lesson.classId,
      classCode: row.lesson.classroom.code,
      className: row.lesson.classroom.name,
      versionId: row.versionId,
      shareId: row.shareId,
      pending: row.shareId === null,
    })),
  };
}

/** Những gì chặn vào thùng rác (8.6): chia sẻ chưa hết hạn, buổi, đề bài. */
export function blockingUsage(usage: VersionUsage) {
  const shares = usage.shares.filter(
    (share) => share.state === "ACTIVE" || share.state === "SCHEDULED",
  );
  return {
    blocked:
      shares.length > 0 ||
      usage.lessons.length > 0 ||
      usage.assignments.length > 0,
    shares,
    lessons: usage.lessons,
    assignments: usage.assignments,
  };
}

/** Lý do không xóa vật lý được (STORAGE-044): tư liệu giữ lại lúc kết thúc lớp. */
export async function protectedVersionIds(
  { tx, workspaceId }: Scope,
  versionIds: readonly string[],
) {
  if (!versionIds.length) return new Set<string>();
  const materials = await tx.completionMaterial.findMany({
    where: {
      workspaceId,
      kind: "DOCUMENT",
      versionId: { in: [...versionIds] },
    },
    select: { versionId: true },
  });
  return new Set(
    materials
      .map((row) => row.versionId)
      .filter((id): id is string => Boolean(id)),
  );
}

/** Tóm tắt "nơi dùng" cho chi tiết lỗi (chỉ mã, không nội dung). */
export function usageDetails(usage: ReturnType<typeof blockingUsage>) {
  return {
    shares: usage.shares.map((row) => ({
      classCode: row.classCode,
      className: row.className,
    })),
    lessons: usage.lessons.map((row) => ({
      lessonCode: row.lessonCode,
      classCode: row.classCode,
    })),
    assignments: usage.assignments.map((row) => ({ code: row.code })),
  };
}
