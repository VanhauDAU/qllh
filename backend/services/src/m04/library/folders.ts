/**
 * Thư mục ảo nhiều cấp (thiết kế 8.8, `DOCUMENT-004–012`). Root một/workspace,
 * không đổi tên/xóa/di chuyển. Thư mục chỉ là cách sắp xếp: di chuyển không
 * đổi key, quyền hay chia sẻ (`DOCUMENT-011`).
 */
import { Prisma } from "@qllh/database";
import { M04_EVENTS, M04_LIMITS, folderColors } from "@qllh/domain";
import { z } from "zod";
import { withCapacityLock, type M02Actor } from "../../m02/shared";
import {
  dbNow,
  ensureLibraryRoot,
  m04Error,
  mapM04TriggerViolation,
  mapM04UniqueViolation,
  readM04Settings,
  teacherTransaction,
} from "../shared";
import {
  assertLibraryVersion,
  libraryEvent,
  loadFolder,
  lockLibrary,
  normalizeName,
  type Scope,
  libraryIdSchema,
} from "./common";

const folderName = z.string().trim().min(1).max(M04_LIMITS.folderNameMax);
const createSchema = z.object({
  parentId: libraryIdSchema.optional(),
  name: folderName,
  color: z.enum(folderColors).nullable().optional(),
  description: z
    .string()
    .trim()
    .max(M04_LIMITS.folderDescriptionMax)
    .nullable()
    .optional(),
});
const updateSchema = z.object({
  expectedVersion: z.number().int().min(0),
  name: folderName.optional(),
  color: z.enum(folderColors).nullable().optional(),
  description: z
    .string()
    .trim()
    .max(M04_LIMITS.folderDescriptionMax)
    .nullable()
    .optional(),
  favorite: z.boolean().optional(),
});
const moveSchema = z.object({
  expectedVersion: z.number().int().min(0),
  parentId: libraryIdSchema,
});

export type FolderNode = {
  id: string;
  parentId: string | null;
  isRoot: boolean;
  name: string;
  color: string | null;
  description: string | null;
  favorite: boolean;
  depth: number;
  documentCount: number;
  version: number;
  createdAt: Date;
  updatedAt: Date;
};

async function mapFolderErrors<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    throw (
      mapM04UniqueViolation(error) ?? mapM04TriggerViolation(error) ?? error
    );
  }
}

/** Cây thư mục (chưa vào thùng rác) + số tài liệu trực tiếp. */
export async function listFolderTree(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const rootId = await ensureRootIfWritable({ tx, workspaceId }, actor);
      const [folders, counts] = await Promise.all([
        tx.folder.findMany({
          where: { workspaceId, trashedAt: null },
          orderBy: [{ depth: "asc" }, { normalizedName: "asc" }],
        }),
        tx.document.groupBy({
          by: ["folderId"],
          where: { workspaceId, trashedAt: null, purgedAt: null },
          _count: { _all: true },
        }),
      ]);
      const byFolder = new Map(
        counts.map((row) => [row.folderId, row._count._all]),
      );
      return {
        rootId,
        folders: folders.map((folder): FolderNode => ({
          id: folder.id,
          parentId: folder.parentId,
          isRoot: folder.isRoot,
          name: folder.name,
          color: folder.color,
          description: folder.description,
          favorite: folder.favorite,
          depth: folder.depth,
          documentCount: byFolder.get(folder.id) ?? 0,
          version: folder.version,
          createdAt: folder.createdAt,
          updatedAt: folder.updatedAt,
        })),
      };
    },
  );
}

/** Root có sẵn (migration backfill); workspace mới thì tạo ở lần đọc đầu. */
async function ensureRootIfWritable(
  { tx, workspaceId }: Scope,
  actor: M02Actor,
) {
  const root = await tx.folder.findFirst({
    where: { workspaceId, isRoot: true },
    select: { id: true },
  });
  if (root) return root.id;
  return ensureLibraryRoot(tx, workspaceId, actor.id);
}

export async function createFolder(actor: M02Actor, rawInput: unknown) {
  const input = createSchema.parse(rawInput);
  return mapFolderErrors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      await lockLibrary(tx, workspaceId);
      const parentId =
        input.parentId ?? (await ensureLibraryRoot(tx, workspaceId, actor.id));
      const parent = await loadFolder(scope, parentId);
      const settings = await readM04Settings(tx, [
        "library.max_folders",
        "library.max_depth",
      ]);
      if (parent.depth + 1 > settings["library.max_depth"])
        throw m04Error("FOLDER_DEPTH_EXCEEDED", {
          maxDepth: settings["library.max_depth"],
        });
      const count = await tx.folder.count({
        where: { workspaceId, trashedAt: null, isRoot: false },
      });
      if (count >= settings["library.max_folders"])
        throw m04Error("LIBRARY_LIMIT_REACHED", {
          kind: "FOLDERS",
          limit: settings["library.max_folders"],
        });
      const folder = await tx.folder.create({
        data: {
          workspaceId,
          parentId: parent.id,
          name: input.name,
          normalizedName: normalizeName(input.name),
          color: input.color ?? null,
          description: input.description || null,
          depth: parent.depth + 1,
          createdById: actor.id,
        },
      });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.folderCreated,
        targetType: "Folder",
        targetId: folder.id,
        payload: { parentId: parent.id },
      });
      return { id: folder.id, version: folder.version };
    }),
  );
}

export async function updateFolder(
  actor: M02Actor,
  folderId: string,
  rawInput: unknown,
) {
  const input = updateSchema.parse(rawInput);
  return mapFolderErrors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const folder = await loadFolder({ tx, workspaceId }, folderId);
      if (folder.isRoot) throw m04Error("ROOT_IMMUTABLE");
      assertLibraryVersion(folder.version, input.expectedVersion);
      const data: Prisma.FolderUpdateInput = { version: { increment: 1 } };
      if (input.name !== undefined) {
        data.name = input.name;
        data.normalizedName = normalizeName(input.name);
      }
      if (input.color !== undefined) data.color = input.color;
      if (input.description !== undefined)
        data.description = input.description || null;
      if (input.favorite !== undefined) data.favorite = input.favorite;
      const updated = await tx.folder.update({
        where: { id: folder.id },
        data,
      });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.folderUpdated,
        targetType: "Folder",
        targetId: folder.id,
        dedupe: String(updated.version),
      });
      return { id: updated.id, version: updated.version };
    }),
  );
}

/**
 * Di chuyển thư mục (thiết kế 8.8): khóa Workspace như coordinator M02, CTE đệ
 * quy chặn vòng lặp, độ sâu mới của cả cây con ≤ giới hạn, rồi cập nhật depth.
 */
export async function moveFolder(
  actor: M02Actor,
  folderId: string,
  rawInput: unknown,
) {
  const input = moveSchema.parse(rawInput);
  return mapFolderErrors(() =>
    teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      withCapacityLock(tx, { workspaceId, classIds: [] }, async () => {
        const scope = { tx, workspaceId };
        const folder = await loadFolder(scope, folderId);
        if (folder.isRoot) throw m04Error("ROOT_IMMUTABLE");
        assertLibraryVersion(folder.version, input.expectedVersion);
        const target = await loadFolder(scope, input.parentId);
        if (target.id === folder.parentId)
          return { id: folder.id, version: folder.version };
        const subtree = await tx.$queryRaw<
          Array<{ id: string; depth: number }>
        >`
          WITH RECURSIVE sub AS (
            SELECT id, depth FROM "Folder" WHERE id = ${folder.id} AND "workspaceId" = ${workspaceId}
            UNION ALL
            SELECT f.id, f.depth FROM "Folder" f JOIN sub ON f."parentId" = sub.id
            WHERE f."workspaceId" = ${workspaceId}
          )
          SELECT id, depth FROM sub`;
        if (subtree.some((row) => row.id === target.id))
          throw m04Error("FOLDER_CYCLE");
        const deepest = Math.max(...subtree.map((row) => row.depth));
        const shift = target.depth + 1 - folder.depth;
        const settings = await readM04Settings(tx, ["library.max_depth"]);
        if (deepest + shift > settings["library.max_depth"])
          throw m04Error("FOLDER_DEPTH_EXCEEDED", {
            maxDepth: settings["library.max_depth"],
          });
        const updated = await tx.folder.update({
          where: { id: folder.id },
          data: { parentId: target.id, version: { increment: 1 } },
        });
        if (shift !== 0)
          await tx.$executeRaw`
            UPDATE "Folder" SET depth = depth + ${shift}
            WHERE "workspaceId" = ${workspaceId}
              AND id IN (${Prisma.join(subtree.map((row) => row.id))})`;
        await libraryEvent(tx, {
          actor,
          workspaceId,
          event: M04_EVENTS.folderMoved,
          targetType: "Folder",
          targetId: folder.id,
          before: { parentId: folder.parentId },
          after: { parentId: target.id },
          dedupe: String(updated.version),
        });
        return { id: updated.id, version: updated.version };
      }),
    ),
  );
}

/**
 * Xóa thư mục rỗng (`FOLDER_NOT_EMPTY`, AT-021). Không còn hàng nào trỏ tới thì
 * xóa hẳn; còn tài liệu trong thùng rác trỏ tới thì chỉ ẩn (`trashedAt`) — khôi
 * phục tài liệu đó sẽ về thư mục gốc.
 */
export async function deleteFolder(actor: M02Actor, folderId: string) {
  return mapFolderErrors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      await lockLibrary(tx, workspaceId);
      const folder = await loadFolder({ tx, workspaceId }, folderId);
      if (folder.isRoot) throw m04Error("ROOT_IMMUTABLE");
      const [liveFolders, liveDocuments] = await Promise.all([
        tx.folder.count({
          where: { workspaceId, parentId: folder.id, trashedAt: null },
        }),
        tx.document.count({
          where: {
            workspaceId,
            folderId: folder.id,
            trashedAt: null,
            purgedAt: null,
          },
        }),
      ]);
      if (liveFolders || liveDocuments)
        throw m04Error("FOLDER_NOT_EMPTY", {
          folders: liveFolders,
          documents: liveDocuments,
        });
      const [anyFolder, anyDocument] = await Promise.all([
        tx.folder.count({ where: { workspaceId, parentId: folder.id } }),
        tx.document.count({ where: { workspaceId, folderId: folder.id } }),
      ]);
      const now = await dbNow(tx);
      if (anyFolder || anyDocument)
        await tx.folder.update({
          where: { id: folder.id },
          data: { trashedAt: now, version: { increment: 1 } },
        });
      else await tx.folder.delete({ where: { id: folder.id } });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.folderTrashed,
        targetType: "Folder",
        targetId: folder.id,
      });
      return { id: folder.id };
    }),
  );
}

/** Đường dẫn từ root tới thư mục (breadcrumb). */
export async function folderPath({ tx, workspaceId }: Scope, folderId: string) {
  return tx.$queryRaw<Array<{ id: string; name: string; isRoot: boolean }>>`
    WITH RECURSIVE up AS (
      SELECT id, "parentId", name, "isRoot", depth FROM "Folder"
      WHERE id = ${folderId} AND "workspaceId" = ${workspaceId}
      UNION ALL
      SELECT f.id, f."parentId", f.name, f."isRoot", f.depth FROM "Folder" f JOIN up ON f.id = up."parentId"
      WHERE f."workspaceId" = ${workspaceId}
    )
    SELECT id, name, "isRoot" FROM up ORDER BY depth`;
}

/** ID thư mục và mọi thư mục con chưa vào thùng rác. */
export async function folderSubtreeIds(
  { tx, workspaceId }: Scope,
  folderId: string,
) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    WITH RECURSIVE sub AS (
      SELECT id FROM "Folder" WHERE id = ${folderId} AND "workspaceId" = ${workspaceId} AND "trashedAt" IS NULL
      UNION ALL
      SELECT f.id FROM "Folder" f JOIN sub ON f."parentId" = sub.id
      WHERE f."workspaceId" = ${workspaceId} AND f."trashedAt" IS NULL
    )
    SELECT id FROM sub`;
  return rows.map((row) => row.id);
}
