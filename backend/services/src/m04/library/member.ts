/**
 * Phần học viên (thiết kế 8.9, 12.4, `DOCUMENT-047–051`, `DOCUMENT-060`): chỉ
 * đọc qua projection `member_documents` — không cây thư mục, không ghi chú nội
 * bộ, không lịch sử phiên bản, không lớp khác. DTO theo whitelist khóa.
 */
import {
  formatGroupSchema,
  isPreviewable,
  toSearchText,
  type FormatGroup,
} from "@qllh/domain";
import { z } from "zod";
import { libraryIdSchema } from "./common";
import type { M01Actor } from "../../m01/shared";
import { memberLessons } from "../../m03/shared/projection";
import {
  m04Error,
  memberAccess,
  memberDocumentByShare,
  memberDocuments,
  studentReadTransaction,
} from "../shared";
import { serveMemberObject, type ServeMode } from "../storage/serve";

const listSchema = z.object({
  membershipId: libraryIdSchema.optional(),
  q: z.string().trim().max(100).optional(),
  format: z.union([formatGroupSchema, z.literal("LINK")]).optional(),
  lessonId: libraryIdSchema.optional(),
});

export type MemberDocumentView = {
  shareId: string;
  membershipId: string;
  classId: string;
  className: string;
  code: string;
  title: string;
  description: string | null;
  kind: "FILE" | "LINK";
  group: FormatGroup | "LINK" | null;
  bytes: number | null;
  allowDownload: boolean;
  canPreview: boolean;
  externalUrl: string | null;
  externalProvider: "YOUTUBE" | "DRIVE" | "OTHER" | null;
  sharedAt: Date;
  expiresAt: Date | null;
  lessonIds: string[];
  lessons: Array<{
    id: string;
    code: string;
    title: string | null;
    startsAt: Date;
  }>;
};

export type MemberClassOption = {
  membershipId: string;
  classId: string;
  className: string;
  mode: "LIVE" | "SNAPSHOT";
};

/** Membership của học viên đọc được tài liệu (để lọc theo lớp). */
async function readableMemberships(actor: M01Actor) {
  const memberships = await studentReadTransaction(actor, (tx) =>
    tx.membership.findMany({
      where: { student: { userId: actor.id } },
      orderBy: { joinedAt: "desc" },
      select: {
        id: true,
        classId: true,
        classroom: { select: { name: true } },
      },
    }),
  );
  return studentReadTransaction(actor, async (tx) => {
    const options: MemberClassOption[] = [];
    for (const membership of memberships) {
      const access = await memberAccess(tx, membership.id);
      if (!access || access.mode === "NONE") continue;
      options.push({
        membershipId: membership.id,
        classId: membership.classId,
        className: membership.classroom.name,
        mode: access.mode,
      });
    }
    return options;
  });
}

export async function listMyDocuments(actor: M01Actor, rawInput: unknown) {
  const input = listSchema.parse(rawInput);
  const classes = await readableMemberships(actor);
  const targets = input.membershipId
    ? classes.filter((row) => row.membershipId === input.membershipId)
    : classes;
  const query = input.q ? toSearchText(input.q) : "";
  return studentReadTransaction(actor, async (tx) => {
    // `member_lessons` nhận cửa sổ ≤ 400 ngày: ghép 4 cửa sổ quanh hiện tại.
    const lessons = new Map<
      string,
      Awaited<ReturnType<typeof memberLessons>>[number]
    >();
    const day = 86_400_000;
    const origin = Date.now() - 3 * 365 * day;
    for (let index = 0; index < 4; index += 1)
      for (const row of await memberLessons(
        tx,
        new Date(origin + index * 365 * day),
        new Date(origin + (index + 1) * 365 * day),
      ))
        lessons.set(row.id, row);
    const items: MemberDocumentView[] = [];
    for (const target of targets) {
      for (const row of await memberDocuments(tx, target.membershipId)) {
        const group = row.kind === "LINK" ? "LINK" : row.formatGroup;
        if (input.format && group !== input.format) continue;
        if (input.lessonId && !row.lessonIds.includes(input.lessonId)) continue;
        if (
          query &&
          !toSearchText(row.title, row.code, row.description).includes(query)
        )
          continue;
        items.push({
          shareId: row.shareId,
          membershipId: target.membershipId,
          classId: row.classId,
          className: target.className,
          code: row.code,
          title: row.title,
          description: row.description,
          kind: row.kind,
          group,
          bytes: row.bytes === null ? null : Number(row.bytes),
          allowDownload: row.allowDownload,
          canPreview:
            row.kind === "LINK" ||
            Boolean(row.formatGroup && isPreviewable(row.formatGroup)),
          externalUrl: row.externalUrl,
          externalProvider: row.externalProvider,
          sharedAt: row.sharedAt,
          expiresAt: row.expiresAt,
          lessonIds: row.lessonIds,
          lessons: row.lessonIds
            .map((id) => lessons.get(id))
            .filter((lesson) => lesson !== undefined)
            .map((lesson) => ({
              id: lesson.id,
              code: lesson.code,
              title: lesson.title,
              startsAt: lesson.startsAt,
            })),
        });
      }
    }
    items.sort((a, b) => b.sharedAt.getTime() - a.sharedAt.getTime());
    return {
      classes,
      completed: targets.some((row) => row.mode === "SNAPSHOT"),
      items,
    };
  });
}

/** Mở/tải tệp của một chia sẻ đọc được; ngoài phạm vi → 404 (không lộ tồn tại). */
export async function serveMyShareFile(
  actor: M01Actor,
  input: { membershipId: string; shareId: string },
  options: { mode: ServeMode; range: string | null },
) {
  libraryIdSchema.parse(input.membershipId);
  libraryIdSchema.parse(input.shareId);
  const row = await studentReadTransaction(actor, (tx) =>
    memberDocumentByShare(tx, input.membershipId, input.shareId),
  );
  if (!row || !row.assetId) throw m04Error("FILE_NOT_FOUND", undefined, 404);
  return serveMemberObject(
    actor,
    {
      membershipId: input.membershipId,
      assetId: row.assetId,
      allowDownload: row.allowDownload,
    },
    options,
  );
}
