/**
 * "Nơi dùng" của phiên bản (thiết kế 8.6, 8.9, `DOCUMENT-055`): chia sẻ còn
 * hiệu lực theo lớp, buổi đang gắn, nhật ký (bản nháp/bản đăng). Dùng cho tab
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

export type JournalUsage = {
  journalId: string;
  journalCode: string;
  classId: string;
  className: string;
  lessonCode: string;
  versionId: string;
  /** Bản đăng đang hiệu lực (học viên đang xem) hay bản nháp. */
  where: "PUBLISHED" | "DRAFT";
};

export type VersionUsage = {
  shares: ShareUsage[];
  lessons: LessonUsage[];
  journals: JournalUsage[];
};

export async function versionUsage(
  { tx, workspaceId }: Scope,
  versionIds: readonly string[],
  options: { includeRevoked?: boolean } = {},
): Promise<VersionUsage> {
  const ids = [...new Set(versionIds)];
  if (!ids.length) return { shares: [], lessons: [], journals: [] };
  const now = await dbNow(tx);
  const [shares, lessons, attachments] = await Promise.all([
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
    tx.journalAttachment.findMany({
      where: { workspaceId, versionId: { in: ids } },
      select: {
        versionId: true,
        revisionId: true,
        revision: {
          select: {
            journal: {
              select: {
                id: true,
                code: true,
                status: true,
                classId: true,
                draftRevisionId: true,
                publishedRevisionId: true,
                classroom: { select: { name: true } },
                lesson: { select: { code: true } },
              },
            },
          },
        },
      },
    }),
  ]);
  const journals = new Map<string, JournalUsage>();
  for (const row of attachments) {
    const journal = row.revision.journal;
    const where =
      journal.status === "PUBLISHED" &&
      journal.publishedRevisionId === row.revisionId
        ? "PUBLISHED"
        : journal.draftRevisionId === row.revisionId
          ? "DRAFT"
          : null;
    if (!where) continue;
    const key = `${journal.id}:${row.versionId}:${where}`;
    if (!journals.has(key))
      journals.set(key, {
        journalId: journal.id,
        journalCode: journal.code,
        classId: journal.classId,
        className: journal.classroom.name,
        lessonCode: journal.lesson.code,
        versionId: row.versionId,
        where,
      });
  }
  return {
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
    journals: [...journals.values()],
  };
}

/** Những gì chặn vào thùng rác (8.6): chia sẻ chưa hết hạn, buổi đang gắn, nhật ký đăng. */
export function blockingUsage(usage: VersionUsage) {
  const shares = usage.shares.filter(
    (share) => share.state === "ACTIVE" || share.state === "SCHEDULED",
  );
  const journals = usage.journals.filter((row) => row.where === "PUBLISHED");
  return {
    blocked:
      shares.length > 0 || usage.lessons.length > 0 || journals.length > 0,
    shares,
    lessons: usage.lessons,
    journals,
  };
}

/** Lý do không xóa vật lý được (STORAGE-044): bản nhật ký từng đăng, tư liệu lúc kết thúc lớp. */
export async function protectedVersionIds(
  { tx, workspaceId }: Scope,
  versionIds: readonly string[],
) {
  if (!versionIds.length) return new Set<string>();
  const [attachments, materials] = await Promise.all([
    tx.journalAttachment.findMany({
      where: {
        workspaceId,
        versionId: { in: [...versionIds] },
        revision: { publishedAt: { not: null } },
      },
      select: { versionId: true },
    }),
    tx.completionMaterial.findMany({
      where: {
        workspaceId,
        kind: "DOCUMENT",
        versionId: { in: [...versionIds] },
      },
      select: { versionId: true },
    }),
  ]);
  return new Set(
    [...attachments, ...materials]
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
    journals: usage.journals.map((row) => ({
      journalCode: row.journalCode,
      className: row.className,
    })),
  };
}
