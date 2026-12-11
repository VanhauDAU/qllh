import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import {
  addLinkVersion,
  attachLessonDocuments,
  bulkDocuments,
  completeUpload,
  copyDocument,
  createFolder,
  createLinkDocument,
  createShares,
  createUpload,
  deleteFolder,
  detachLessonDocument,
  getDocument,
  libraryStats,
  listClassShares,
  listDocuments,
  listFolderTree,
  listLessonDocuments,
  listMyDocuments,
  listTrash,
  makeVersionCurrent,
  moveFolder,
  previewShareSwitch,
  processUploadedObject,
  provisionTeacher,
  publishLessons,
  purgeDocument,
  removeVersion,
  restoreDocument,
  revokeShare,
  saveDocumentNote,
  serveMyShareFile,
  switchShareVersion,
  trashDocument,
  updateDocument,
} from "@qllh/services";
import {
  m04Bucket,
  m04Storage,
} from "../../backend/services/src/m04/storage/s3";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";
import {
  m03Class,
  m03Lesson,
  m03Membership,
  m03Student,
} from "../support/m03-fixtures";

/*
 * Kho tài liệu M04 (M04-03/04) trên PostgreSQL + RustFS thật: tải lên tạo tài
 * liệu, trùng tên, phiên bản, thư mục, liên kết, sao chép, thùng rác, chia sẻ
 * theo phiên bản + lớp (AT-022), gắn buổi, quyền học viên.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const phone = () =>
  `+845${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`;

type Teacher = { userId: string; workspaceId: string };
let t: Teacher;
const actor = () => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: randomUUID(),
});
const studentActor = (user: { id: string; email: string }) => ({
  id: user.id,
  role: "STUDENT" as const,
  email: user.email,
  requestId: randomUUID(),
});

async function rejects(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    return error as { code?: string; details?: Record<string, unknown> };
  }
  throw new Error("expected rejection");
}

function pdf(label: string) {
  return Buffer.from(
    `%PDF-1.4\n% ${label}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`,
  );
}

async function upload(
  name: string,
  body: Buffer,
  context: { folderId?: string; documentId?: string } = {},
) {
  const ticket = await createUpload(actor(), {
    purpose: "DOCUMENT_FILE",
    name,
    bytes: body.length,
    declaredMime: "application/pdf",
    context,
  });
  const put = await fetch(ticket.url!, {
    method: "PUT",
    headers: { "content-type": "application/pdf" },
    body: new Uint8Array(body),
  });
  expect(put.ok).toBe(true);
  await completeUpload(actor(), ticket.uploadId, {});
  await processUploadedObject({
    assetId: ticket.uploadId,
    workspaceId: t.workspaceId,
    requestId: ids.requestId,
  });
  const version = await owner.documentVersion.findFirstOrThrow({
    where: { assetId: ticket.uploadId },
  });
  return {
    assetId: ticket.uploadId,
    versionId: version.id,
    documentId: version.documentId,
  };
}

async function objectKeys() {
  const page = await m04Storage.send(
    new ListObjectsV2Command({
      Bucket: m04Bucket(),
      Prefix: `ws/${t.workspaceId}/`,
    }),
  );
  return (page.Contents ?? []).map((item) => item.Key!);
}

async function student(classId: string, name: string) {
  const { user, student: profile } = await m03Student(owner, {
    workspaceId: t.workspaceId,
    suffix,
    name,
    code: `HV${tag()}`,
  });
  const membership = await m03Membership(owner, {
    workspaceId: t.workspaceId,
    classId,
    studentId: profile.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
  return { user, membership };
}

let rootId: string;

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  t = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: "Giáo viên kho",
      email: ids.email("lib"),
      phoneE164: phone(),
      workspaceName: `M04L ${suffix}`,
      workspaceSlug: `lib-${suffix}`,
    },
  );
  rootId = (await listFolderTree(actor())).rootId;
});

afterAll(async () => {
  if (t)
    for (const key of await objectKeys())
      await m04Storage.send(
        new DeleteObjectCommand({ Bucket: m04Bucket(), Key: key }),
      );
  await cleanupFixtures(suffix);
});

describe("M04 kho — tải lên, trùng tên, phiên bản", () => {
  it("tải lên tạo tài liệu ở thư mục gốc, READY thì thành phiên bản hiện tại", async () => {
    const first = await upload("Bài 1.pdf", pdf("v1"));
    const detail = await getDocument(actor(), first.documentId);
    expect(detail.name).toBe("Bài 1");
    expect(detail.code).toMatch(/^TL\d{3}$/);
    expect(detail.folderId).toBe(rootId);
    expect(detail.status).toBe("READY");
    expect(detail.current?.id).toBe(first.versionId);
    expect(detail.current?.group).toBe("PDF");
    expect(detail.todos).toEqual([{ kind: "NOT_SHARED" }]);

    // Trùng tên: báo kèm tài liệu và gợi ý tên, không tạo gì.
    const conflict = await rejects(() =>
      createUpload(actor(), {
        purpose: "DOCUMENT_FILE",
        name: "bài 1.PDF",
        bytes: 100,
        context: {},
      }),
    );
    expect(conflict.code).toBe("NAME_CONFLICT");
    expect(conflict.details).toMatchObject({
      documentId: first.documentId,
      suggestion: "bài 1 (2)",
    });

    // Phiên bản mới của chính tài liệu đó.
    const second = await upload("Bài 1 sửa.pdf", pdf("v2-longer"), {
      documentId: first.documentId,
    });
    expect(second.documentId).toBe(first.documentId);
    const v2 = await getDocument(actor(), first.documentId);
    expect(v2.current?.number).toBe(2);
    expect(v2.versions.map((row) => [row.number, row.isCurrent])).toEqual([
      [2, true],
      [1, false],
    ]);

    // Đặt V1 làm hiện tại rồi bỏ V2 (không còn tham chiếu) → tệp bị xóa.
    const stale = await rejects(() =>
      makeVersionCurrent(actor(), first.documentId, first.versionId, {
        expectedVersion: v2.version + 5,
      }),
    );
    expect(stale.code).toBe("STALE_VERSION");
    await makeVersionCurrent(actor(), first.documentId, first.versionId, {
      expectedVersion: v2.version,
    });
    const current = await rejects(() =>
      removeVersion(actor(), first.documentId, first.versionId),
    );
    expect(current.code).toBe("VERSION_IN_USE");
    await removeVersion(actor(), first.documentId, second.versionId);
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: second.assetId },
    });
    expect(asset.status).toBe("DELETED");
    const after = await getDocument(actor(), first.documentId);
    expect(
      after.versions.find((row) => row.id === second.versionId)?.trashed,
    ).toBe(true);
  });

  it("hủy lượt tải dọn tài liệu đang xử lý", async () => {
    const ticket = await createUpload(actor(), {
      purpose: "DOCUMENT_FILE",
      name: "Tạm.pdf",
      bytes: 50,
      context: {},
    });
    const version = await owner.documentVersion.findFirstOrThrow({
      where: { assetId: ticket.uploadId },
    });
    const listed = await listDocuments(actor(), { folderId: rootId });
    expect(
      listed.items.find((row) => row.id === version.documentId)?.status,
    ).toBe("PROCESSING");
    const { cancelUpload } = await import("@qllh/services");
    await cancelUpload(actor(), ticket.uploadId);
    expect(
      await owner.document.findUnique({ where: { id: version.documentId } }),
    ).toBeNull();
  });
});

describe("M04 kho — thư mục, liên kết, tìm kiếm", () => {
  it("cây thư mục: trùng tên, vòng lặp, độ sâu, xóa thư mục còn tài liệu", async () => {
    const a = await createFolder(actor(), { name: "Giáo trình" });
    const dup = await rejects(() =>
      createFolder(actor(), { name: "giáo trình " }),
    );
    expect(dup.code).toBe("NAME_CONFLICT");
    const b = await createFolder(actor(), { parentId: a.id, name: "Ngữ pháp" });
    const cycle = await rejects(() =>
      moveFolder(actor(), a.id, { parentId: b.id, expectedVersion: a.version }),
    );
    expect(cycle.code).toBe("FOLDER_CYCLE");
    let parent = b.id;
    for (let depth = 3; depth <= 10; depth += 1)
      parent = (
        await createFolder(actor(), { parentId: parent, name: `C${depth}` })
      ).id;
    const deep = await rejects(() =>
      createFolder(actor(), { parentId: parent, name: "Quá sâu" }),
    );
    expect(deep.code).toBe("FOLDER_DEPTH_EXCEEDED");

    const link = await createLinkDocument(actor(), {
      folderId: b.id,
      name: "Video bài 2",
      url: "https://youtu.be/dQw4w9WgXcQ",
      tags: ["video", "Video"],
    });
    const notEmpty = await rejects(() => deleteFolder(actor(), b.id));
    expect(notEmpty.code).toBe("FOLDER_NOT_EMPTY");
    const detail = await getDocument(actor(), link.id);
    expect(detail.kind).toBe("LINK");
    expect(detail.tags).toEqual(["video"]);
    expect(detail.current?.externalProvider).toBe("YOUTUBE");
    expect(detail.path.map((row) => row.name)).toEqual([
      "Tài liệu",
      "Giáo trình",
      "Ngữ pháp",
    ]);

    // Đổi URL = phiên bản mới; http bị từ chối.
    await expect(
      addLinkVersion(actor(), link.id, { url: "http://example.com" }),
    ).rejects.toThrow();
    const v2 = await addLinkVersion(actor(), link.id, {
      url: "https://drive.google.com/file/d/abcdefghijklmnop/view",
    });
    expect(v2.number).toBe(2);

    // Tìm không dấu trong cây con.
    const found = await listDocuments(actor(), {
      folderId: a.id,
      q: "video bai",
    });
    expect(found.items.map((row) => row.id)).toEqual([link.id]);
    const byTag = await listDocuments(actor(), { tag: "video" });
    expect(byTag.items.map((row) => row.id)).toContain(link.id);

    // Di chuyển thư mục giữ nguyên tài liệu; xóa thư mục rỗng.
    const other = await createFolder(actor(), { name: "Lưu trữ" });
    const moved = await moveFolder(actor(), b.id, {
      parentId: other.id,
      expectedVersion: b.version,
    });
    expect(moved.version).toBe(b.version + 1);
    const tree = await listFolderTree(actor());
    expect(tree.folders.find((row) => row.id === b.id)).toMatchObject({
      parentId: other.id,
      depth: 2,
      documentCount: 1,
    });
    const empty = await createFolder(actor(), { name: "Rỗng" });
    await deleteFolder(actor(), empty.id);
    expect(
      await owner.folder.findUnique({ where: { id: empty.id } }),
    ).toBeNull();
  });

  it("ghi chú nội bộ, đổi tên trùng, hàng loạt báo từng mục", async () => {
    const one = await createLinkDocument(actor(), {
      name: "Từ vựng A",
      url: "https://example.com/a",
    });
    const two = await createLinkDocument(actor(), {
      name: "Từ vựng B",
      url: "https://example.com/b",
    });
    await saveDocumentNote(actor(), one.id, { body: "Chỉ mình tôi thấy" });
    const detail = await getDocument(actor(), one.id);
    expect(detail.note?.body).toBe("Chỉ mình tôi thấy");
    const twoDetail = await getDocument(actor(), two.id);
    const rename = await rejects(() =>
      updateDocument(actor(), two.id, {
        expectedVersion: twoDetail.version,
        name: "từ vựng a",
      }),
    );
    expect(rename.code).toBe("NAME_CONFLICT");
    const folder = await createFolder(actor(), { name: "Từ vựng" });
    const bulk = await bulkDocuments(actor(), {
      action: "move",
      documentIds: [one.id, two.id, "khong-ton-tai"],
      folderId: folder.id,
    });
    expect(bulk.succeeded).toBe(2);
    expect(
      bulk.results.find((row) => row.id === "khong-ton-tai"),
    ).toMatchObject({
      ok: false,
      code: "DOCUMENT_NOT_FOUND",
    });
    const stats = await libraryStats(actor());
    expect(stats.documents).toBeGreaterThanOrEqual(3);
    expect(stats.unshared).toBe(stats.documents - stats.shared);
  });
});

describe("M04 kho — chia sẻ theo phiên bản + lớp (AT-022)", () => {
  it("V1 cho A và B, V2 cho C; thu hồi A không ảnh hưởng B/C; học viên đọc đúng", async () => {
    const [classA, classB, classC] = await Promise.all(
      [0, 1, 2].map(() =>
        m03Class(owner, {
          workspaceId: t.workspaceId,
          teacherId: t.userId,
          tag: tag(),
        }),
      ),
    );
    const draftClass = await owner.classroom.update({
      where: {
        id: (
          await m03Class(owner, {
            workspaceId: t.workspaceId,
            teacherId: t.userId,
            tag: tag(),
          })
        ).id,
      },
      data: { status: "DRAFT" },
    });
    const sa = await student(classA.id, `a${tag()}`);
    const sb = await student(classB.id, `b${tag()}`);

    const v1 = await upload("Đề cương.pdf", pdf("outline-1"));
    const shared = await createShares(actor(), {
      versionId: v1.versionId,
      classIds: [classA.id, classB.id, draftClass.id],
      title: "Đề cương khóa học",
    });
    expect(shared.created).toBe(2);
    expect(
      shared.results.find((row) => row.classId === draftClass.id)?.code,
    ).toBe("SHARE_NOT_ALLOWED");
    const again = await createShares(actor(), {
      versionId: v1.versionId,
      classIds: [classA.id],
    });
    expect(again.results[0]).toMatchObject({ ok: false, code: "SHARE_EXISTS" });

    const v2 = await upload("Đề cương mới.pdf", pdf("outline-2"), {
      documentId: v1.documentId,
    });
    await createShares(actor(), {
      documentId: v1.documentId,
      classIds: [classC.id],
    });
    const shareA = shared.results.find(
      (row) => row.classId === classA.id,
    )!.shareId!;
    const shareB = shared.results.find(
      (row) => row.classId === classB.id,
    )!.shareId!;
    const classShares = await listClassShares(actor(), classB.id);
    expect(classShares.items[0]).toMatchObject({ id: shareB, outdated: true });
    expect(classShares.items[0]!.version.number).toBe(1);
    const detail = await getDocument(actor(), v1.documentId);
    expect(
      detail.todos.filter((row) => row.kind === "OUTDATED_SHARE"),
    ).toHaveLength(2);

    // Còn chia sẻ hiệu lực → không vào thùng rác được.
    const inUse = await rejects(() => trashDocument(actor(), v1.documentId));
    expect(inUse.code).toBe("DOCUMENT_IN_USE");
    expect((inUse.details?.shares as unknown[]).length).toBe(3);

    // Học viên A đọc được V1 qua chia sẻ; DTO không lộ dữ liệu nội bộ.
    const mine = await listMyDocuments(studentActor(sa.user), {});
    expect(mine.items.map((row) => row.shareId)).toEqual([shareA]);
    expect(Object.keys(mine.items[0]!).sort()).toEqual(
      [
        "allowDownload",
        "bytes",
        "canPreview",
        "classId",
        "className",
        "code",
        "description",
        "expiresAt",
        "externalProvider",
        "externalUrl",
        "group",
        "kind",
        "lessonIds",
        "lessons",
        "membershipId",
        "shareId",
        "sharedAt",
        "title",
      ].sort(),
    );
    expect(mine.items[0]!.title).toBe("Đề cương khóa học");
    const served = await serveMyShareFile(
      studentActor(sa.user),
      { membershipId: sa.membership.id, shareId: shareA },
      { mode: "inline", range: null },
    );
    expect(served.kind).toBe("stream");
    // Không đọc được chia sẻ của lớp khác.
    const foreign = await rejects(() =>
      serveMyShareFile(
        studentActor(sa.user),
        { membershipId: sa.membership.id, shareId: shareB },
        { mode: "inline", range: null },
      ),
    );
    expect(foreign.code).toBe("FILE_NOT_FOUND");

    // Thu hồi A: học viên A mất quyền ngay, B vẫn đọc.
    await revokeShare(actor(), shareA, { reason: "Đổi tài liệu" });
    expect((await listMyDocuments(studentActor(sa.user), {})).items).toEqual(
      [],
    );
    expect(
      (await listMyDocuments(studentActor(sb.user), {})).items.map(
        (row) => row.shareId,
      ),
    ).toEqual([shareB]);

    // Đổi phiên bản cho lớp B: buổi đang gắn chuyển sang V2, thu hồi bản cũ.
    const lesson = await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: classB.id,
      teacherId: t.userId,
      startsAt: new Date("2026-03-01T12:00:00Z"),
    });
    await attachLessonDocuments(actor(), lesson.id, {
      versionIds: [v1.versionId],
    });
    const attached = await listLessonDocuments(actor(), lesson.id);
    expect(attached.items[0]).toMatchObject({
      shareId: shareB,
      pending: false,
    });
    const preview = await previewShareSwitch(actor(), shareB, {
      versionId: v2.versionId,
    });
    expect(preview.lessons.map((row) => row.lessonId)).toEqual([lesson.id]);
    const switched = await switchShareVersion(actor(), shareB, {
      versionId: v2.versionId,
      lessonDocumentIds: [attached.items[0]!.id],
      revokeOld: true,
      reason: "Có bản mới",
    });
    expect(switched.moved).toBe(1);
    const afterSwitch = await listLessonDocuments(actor(), lesson.id);
    expect(afterSwitch.items.map((row) => row.version.number)).toEqual([2]);
    const mineB = await listMyDocuments(studentActor(sb.user), {});
    expect(mineB.items).toHaveLength(1);
    expect(mineB.items[0]!.lessons.map((row) => row.id)).toEqual([lesson.id]);
    // Lớp C không bị ảnh hưởng.
    const classCShares = await listClassShares(actor(), classC.id);
    expect(classCShares.items.map((row) => row.state)).toEqual(["ACTIVE"]);
  });

  it("gắn buổi nháp ghi chờ, công bố buổi thì tự chia sẻ; buổi đã công bố cần xác nhận", async () => {
    const classroom = await m03Class(owner, {
      workspaceId: t.workspaceId,
      teacherId: t.userId,
      tag: tag(),
    });
    const doc = await upload(`Bài đọc ${tag()}.pdf`, pdf("reading"));
    const draft = await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: classroom.id,
      teacherId: t.userId,
      startsAt: new Date("2027-05-01T12:00:00Z"),
      status: "DRAFT",
    });
    const pending = await attachLessonDocuments(actor(), draft.id, {
      versionIds: [doc.versionId],
    });
    expect(pending).toEqual({ attached: 1, pending: true });
    expect(
      (await listLessonDocuments(actor(), draft.id)).items[0]?.pending,
    ).toBe(true);
    expect(
      await owner.documentShare.count({ where: { versionId: doc.versionId } }),
    ).toBe(0);
    await publishLessons(actor(), {
      lessons: [{ id: draft.id, expectedVersion: draft.version }],
    });
    const published = await listLessonDocuments(actor(), draft.id);
    expect(published.items[0]).toMatchObject({
      pending: false,
      shareState: "ACTIVE",
    });

    const other = await upload(`Bài nghe ${tag()}.pdf`, pdf("listening"));
    const scheduled = await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: classroom.id,
      teacherId: t.userId,
      startsAt: new Date("2027-05-08T12:00:00Z"),
    });
    const confirm = await rejects(() =>
      attachLessonDocuments(actor(), scheduled.id, {
        versionIds: [other.versionId],
      }),
    );
    expect(confirm.code).toBe("SHARES_CONFIRMATION_REQUIRED");
    await attachLessonDocuments(actor(), scheduled.id, {
      versionIds: [other.versionId],
      confirmShare: true,
    });
    const rows = await listLessonDocuments(actor(), scheduled.id);
    expect(rows.items[0]?.shareState).toBe("ACTIVE");
    // Gỡ khỏi buổi không thu hồi chia sẻ.
    await detachLessonDocument(actor(), scheduled.id, rows.items[0]!.id);
    expect(
      await owner.documentShare.count({
        where: { versionId: other.versionId, revokedAt: null },
      }),
    ).toBe(1);

    // Vào thùng rác kèm gỡ nơi dùng đã chọn (8.6): còn nơi chưa chọn thì
    // DOCUMENT_IN_USE và không đổi gì; chọn đủ thì thu hồi + gỡ + vào thùng rác.
    await attachLessonDocuments(actor(), scheduled.id, {
      versionIds: [other.versionId],
    });
    const { usage } = await getDocument(actor(), other.documentId);
    const shareIds = usage.shares
      .filter((row) => !row.revokedAt)
      .map((row) => row.id);
    const lessonDocumentIds = usage.lessons.map((row) => row.id);
    expect([shareIds.length, lessonDocumentIds.length]).toEqual([1, 1]);
    const partial = await rejects(() =>
      trashDocument(actor(), other.documentId, {
        release: { shareIds, lessonDocumentIds: [], reason: "Dọn kho" },
      }),
    );
    expect(partial.code).toBe("DOCUMENT_IN_USE");
    expect(
      await owner.documentShare.count({
        where: { versionId: other.versionId, revokedAt: null },
      }),
    ).toBe(1);
    await trashDocument(actor(), other.documentId, {
      release: { shareIds, lessonDocumentIds, reason: "Dọn kho" },
    });
    expect(
      await owner.documentShare.count({
        where: { versionId: other.versionId, revokedAt: null },
      }),
    ).toBe(0);
    expect(
      await owner.lessonDocument.count({
        where: { versionId: other.versionId, removedAt: null },
      }),
    ).toBe(0);
    expect(
      (
        await owner.document.findUniqueOrThrow({
          where: { id: other.documentId },
        })
      ).trashedAt,
    ).not.toBeNull();
  });
});

describe("M04 kho — sao chép, thùng rác, xóa vĩnh viễn", () => {
  it("sao chép tệp đặt chỗ quota và xác minh lại như lượt tải", async () => {
    const source = await upload(`Gốc ${tag()}.pdf`, pdf("copy-me"));
    const copy = await copyDocument(actor(), source.documentId, {});
    const version = await owner.documentVersion.findFirstOrThrow({
      where: { documentId: copy.id },
    });
    expect(version.assetId).not.toBe(source.assetId);
    await processUploadedObject({
      assetId: version.assetId!,
      workspaceId: t.workspaceId,
      requestId: ids.requestId,
    });
    const detail = await getDocument(actor(), copy.id);
    expect(detail.status).toBe("READY");
    expect(detail.name).toMatch(/ \(2\)$/);
    expect(detail.usage.shares).toEqual([]);
  });

  it("thùng rác → khôi phục về gốc khi thư mục đã xóa → xóa vĩnh viễn giải phóng byte", async () => {
    const folder = await createFolder(actor(), { name: `Tạm ${tag()}` });
    const doc = await upload(`Rác ${tag()}.pdf`, pdf("trash"), {
      folderId: folder.id,
    });
    await trashDocument(actor(), doc.documentId);
    expect(
      (await owner.mediaAsset.findUniqueOrThrow({ where: { id: doc.assetId } }))
        .status,
    ).toBe("TRASHED");
    await deleteFolder(actor(), folder.id);
    const trash = await listTrash(actor());
    expect(trash.items.find((row) => row.id === doc.documentId)?.daysLeft).toBe(
      trash.retentionDays,
    );
    const restored = await restoreDocument(actor(), doc.documentId);
    expect(restored.folderId).toBe(rootId);
    expect(
      (await owner.mediaAsset.findUniqueOrThrow({ where: { id: doc.assetId } }))
        .status,
    ).toBe("READY");

    await trashDocument(actor(), doc.documentId);
    const before = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: t.workspaceId },
    });
    const purged = await purgeDocument(actor(), doc.documentId);
    expect(purged.freedBytes).toBeGreaterThan(0);
    const after = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: t.workspaceId },
    });
    expect(before.documentBytes - after.documentBytes).toBe(
      BigInt(purged.freedBytes),
    );
    expect(
      (await owner.mediaAsset.findUniqueOrThrow({ where: { id: doc.assetId } }))
        .status,
    ).toBe("DELETED");
    const gone = await rejects(() => getDocument(actor(), doc.documentId));
    expect(gone.code).toBe("DOCUMENT_NOT_FOUND");
    expect((await listTrash(actor())).items.map((row) => row.id)).not.toContain(
      doc.documentId,
    );
  });
});
