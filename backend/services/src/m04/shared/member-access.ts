/**
 * Quyền đọc của học viên (thiết kế 8.9, M04-D08): học viên KHÔNG đọc bảng kho;
 * mọi đọc đi qua hàm SQL SECURITY DEFINER (`member_documents`,
 * `member_can_read_object`, `member_lesson_feedback`). `memberAccessMode` là bản
 * TypeScript của `m04_member_access` để test cùng một bảng ca.
 */
import type { Prisma } from "@qllh/database";
import type {
  CompletionMode,
  DocumentKind,
  ExternalProvider,
  FormatGroup,
  MembershipStatus,
} from "@qllh/domain";

export type MemberAccessMode = "LIVE" | "SNAPSHOT" | "NONE";

export function memberAccessMode(input: {
  membershipStatus: MembershipStatus;
  /** Chế độ của lần kết thúc gần nhất (null khi chưa kết thúc). */
  completionMode: CompletionMode | null;
  userActive: boolean;
  workspaceActive: boolean;
}): MemberAccessMode {
  if (!input.userActive || !input.workspaceActive) return "NONE";
  if (
    input.membershipStatus === "ACTIVE" ||
    input.membershipStatus === "PAUSED"
  )
    return "LIVE";
  if (
    input.membershipStatus === "COMPLETED" &&
    input.completionMode === "MATERIALS_AND_RESULTS"
  )
    return "SNAPSHOT";
  return "NONE";
}

export type MemberDocumentRow = {
  shareId: string;
  versionId: string;
  documentId: string;
  assetId: string | null;
  classId: string;
  membershipId: string;
  code: string;
  title: string;
  description: string | null;
  versionNumber: number;
  kind: DocumentKind;
  formatGroup: FormatGroup | null;
  bytes: bigint | null;
  allowDownload: boolean;
  externalUrl: string | null;
  externalProvider: ExternalProvider | null;
  sharedAt: Date;
  expiresAt: Date | null;
  lessonIds: string[];
};

/** Chế độ đọc của một membership thuộc người dùng hiện tại (null: không thuộc). */
export async function memberAccess(
  tx: Prisma.TransactionClient,
  membershipId: string,
) {
  const [row] = await tx.$queryRaw<
    Array<{
      mode: MemberAccessMode;
      workspaceId: string;
      classId: string;
      completedAt: Date | null;
    }>
  >`SELECT * FROM m04_member_access(${membershipId})`;
  return row ?? null;
}

/** Chia sẻ đọc được của membership (mới nhất trước). */
export function memberDocuments(
  tx: Prisma.TransactionClient,
  membershipId: string,
) {
  return tx.$queryRaw<MemberDocumentRow[]>`
    SELECT * FROM member_documents(${membershipId})
    ORDER BY "sharedAt" DESC, "shareId"`;
}

/** Một chia sẻ cụ thể nếu đọc được; null thì route trả 404 (không lộ tồn tại). */
export async function memberDocumentByShare(
  tx: Prisma.TransactionClient,
  membershipId: string,
  shareId: string,
) {
  const [row] = await tx.$queryRaw<MemberDocumentRow[]>`
    SELECT * FROM member_documents(${membershipId}) WHERE "shareId" = ${shareId}`;
  return row ?? null;
}

/** Học viên được đọc byte của đối tượng (thiết kế 8.4 bước 2). */
export async function memberCanReadObject(
  tx: Prisma.TransactionClient,
  assetId: string,
  membershipId: string,
) {
  const [row] = await tx.$queryRaw<Array<{ ok: boolean }>>`
    SELECT member_can_read_object(${assetId}, ${membershipId}) AS ok`;
  return row?.ok === true;
}
