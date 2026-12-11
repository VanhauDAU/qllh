import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { studentTransaction, type Prisma } from "@qllh/database";
import {
  deleteDraftLesson,
  deleteDraftLessons,
  ensureClassShares,
  ensureLibraryRoot,
  mapM04TriggerViolation,
  mapM04UniqueViolation,
  memberAccess,
  memberCanReadObject,
  memberDocuments,
  nextDocumentCode,
  provisionTeacher,
  recordCompletionMaterial,
  teacherTransaction,
} from "@qllh/services";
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
import { m04Asset, m04Document, m04Share } from "../support/m04-fixtures";

/*
 * Nền M04 (M04-00/01): RLS bảng kho, trigger bất biến/liên kết, partial unique,
 * mã TL/NK, hàm projection học viên (LIVE/SNAPSHOT/NONE), quyền đọc đối tượng,
 * F-06. Dữ liệu tạm chứa `suffix`, tự dọn.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
let lessonDay = 0;
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const phone = () =>
  `+846${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`;

type Teacher = { userId: string; workspaceId: string };
let a: Teacher;
let b: Teacher;
const teacherActor = (t: Teacher) => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const studentActor = (user: { id: string; email: string }) => ({
  id: user.id,
  role: "STUDENT" as const,
  email: user.email,
  requestId: ids.requestId,
});

async function teacher(name: string) {
  const adminId = await fixtureAdmin(suffix);
  return provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: ids.email(name),
      phoneE164: phone(),
      workspaceName: `M04 ${name} ${suffix}`,
      workspaceSlug: `it-${name}-${suffix}`,
    },
  );
}

async function rejects(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    return error;
  }
  throw new Error("expected rejection");
}

const errorText = (error: unknown) =>
  `${String(error)} ${JSON.stringify(error, Object.getOwnPropertyNames(error ?? {}))}`;

/** Lớp + học viên + membership + buổi đã đăng của giáo viên A. */
async function classWithStudent(
  name: string,
  history?: Parameters<typeof m03Membership>[1]["history"],
) {
  const classroom = await m03Class(owner, {
    workspaceId: a.workspaceId,
    teacherId: a.userId,
    tag: tag(),
  });
  const { user, student } = await m03Student(owner, {
    workspaceId: a.workspaceId,
    suffix,
    name: `${name}${tag()}`,
    code: `HV${tag()}`,
  });
  const membership = await m03Membership(owner, {
    workspaceId: a.workspaceId,
    classId: classroom.id,
    studentId: student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
    history,
  });
  const lesson = await m03Lesson(owner, {
    workspaceId: a.workspaceId,
    classId: classroom.id,
    teacherId: a.userId,
    // Mỗi lớp một ngày riêng: chống trùng giờ áp theo workspace.
    startsAt: new Date(Date.UTC(2026, 1, 1 + lessonDay++, 12)),
    status: "COMPLETED",
  });
  return { classroom, user, membership, lesson };
}

/** Một nhận xét (nháp) của một học viên mới trong lớp — dựng nhanh bằng owner. */
async function feedbackOn(classId: string, lessonId: string) {
  const { student } = await m03Student(owner, {
    workspaceId: a.workspaceId,
    suffix,
    name: `fb${tag()}`,
    code: `HV${tag()}`,
  });
  const membership = await m03Membership(owner, {
    workspaceId: a.workspaceId,
    classId,
    studentId: student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
  return owner.lessonFeedback.create({
    data: {
      workspaceId: a.workspaceId,
      lessonId,
      membershipId: membership.id,
      createdById: a.userId,
      rating: "OK",
    },
  });
}

const asStudent = <T>(
  user: { id: string; email: string },
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) => studentTransaction(studentActor(user), work);

beforeAll(async () => {
  a = await teacher("m04a");
  b = await teacher("m04b");
});

afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

describe("mã và thư mục gốc", () => {
  it("cấp TL tuần tự; root một/ workspace và bất biến", async () => {
    const result = await teacherTransaction(
      teacherActor(a),
      { write: true },
      async ({ tx, workspaceId }) => ({
        documents: [
          await nextDocumentCode(tx, workspaceId),
          await nextDocumentCode(tx, workspaceId),
        ],
        roots: [
          await ensureLibraryRoot(tx, workspaceId, a.userId),
          await ensureLibraryRoot(tx, workspaceId, a.userId),
        ],
      }),
    );
    expect(result.documents).toEqual(["TL001", "TL002"]);
    expect(result.roots[0]).toBe(result.roots[1]);

    const rename = await rejects(() =>
      teacherTransaction(teacherActor(a), { write: true }, ({ tx }) =>
        tx.folder.update({
          where: { id: result.roots[0]! },
          data: { name: "Đổi tên" },
        }),
      ),
    );
    expect(mapM04TriggerViolation(rename)?.code).toBe("ROOT_IMMUTABLE");
  });
});

describe("RLS bảng kho", () => {
  it("giáo viên khác workspace và học viên không đọc được bảng/đối tượng M04", async () => {
    const { user } = await classWithStudent("rls");
    const { document, asset } = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
    });
    const own = await teacherTransaction(teacherActor(a), {}, ({ tx }) =>
      tx.document.findMany({ where: { id: document.id } }),
    );
    expect(own).toHaveLength(1);
    const other = await teacherTransaction(teacherActor(b), {}, ({ tx }) =>
      Promise.all([
        tx.document.count({ where: { id: document.id } }),
        tx.mediaAsset.count({ where: { id: asset.id } }),
        tx.folder.count({ where: { workspaceId: a.workspaceId } }),
      ]),
    );
    expect(other).toEqual([0, 0, 0]);
    const student = await asStudent(user, (tx) =>
      Promise.all([
        tx.document.count(),
        tx.documentVersion.count(),
        tx.documentShare.count(),
        tx.lessonFeedback.count(),
        tx.folder.count(),
        tx.mediaAsset.count({ where: { id: asset.id } }),
      ]),
    );
    expect(student).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe("chia sẻ", () => {
  it("ensureClassShares tạo một lần; chia sẻ trùng ánh xạ SHARE_EXISTS; chưa sẵn sàng thì chặn", async () => {
    const classroom = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const ready = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
    });
    const pending = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      assetStatus: "PENDING",
    });
    const share = (versionIds: string[]) =>
      teacherTransaction(
        teacherActor(a),
        { write: true },
        ({ tx, workspaceId }) =>
          ensureClassShares(
            { tx, workspaceId },
            {
              classId: classroom.id,
              versionIds,
              actorId: a.userId,
              requestId: ids.requestId,
            },
          ),
      );
    const first = await share([ready.version.id, ready.version.id]);
    const second = await share([ready.version.id]);
    expect(first.size).toBe(1);
    expect(second.get(ready.version.id)).toBe(first.get(ready.version.id));

    const notReady = (await rejects(() => share([pending.version.id]))) as {
      code?: string;
    };
    expect(notReady.code).toBe("OBJECT_NOT_READY");

    const duplicate = await rejects(() =>
      teacherTransaction(teacherActor(a), { write: true }, ({ tx }) =>
        tx.documentShare.create({
          data: {
            workspaceId: a.workspaceId,
            versionId: ready.version.id,
            classId: classroom.id,
            startsAt: new Date(),
            createdById: a.userId,
          },
        }),
      ),
    );
    expect(mapM04UniqueViolation(duplicate)?.code).toBe("SHARE_EXISTS");
  });
});

describe("trigger bất biến và liên kết", () => {
  it("nhận xét: học viên phải thuộc lớp của buổi; buổi/học viên không đổi được", async () => {
    const one = await classWithStudent("fb1");
    const two = await classWithStudent("fb2");
    const wrongClass = await rejects(() =>
      teacherTransaction(teacherActor(a), { write: true }, ({ tx }) =>
        tx.lessonFeedback.create({
          data: {
            workspaceId: a.workspaceId,
            lessonId: one.lesson.id,
            membershipId: two.membership.id,
            createdById: a.userId,
            rating: "OK",
          },
        }),
      ),
    );
    expect(errorText(wrongClass)).toContain(
      "M04_LINK_MISMATCH lessonFeedback.membership",
    );
    const row = await teacherTransaction(
      teacherActor(a),
      { write: true },
      ({ tx }) =>
        tx.lessonFeedback.create({
          data: {
            workspaceId: a.workspaceId,
            lessonId: one.lesson.id,
            membershipId: one.membership.id,
            createdById: a.userId,
            rating: "GREAT",
          },
        }),
    );
    const move = await rejects(() =>
      teacherTransaction(teacherActor(a), { write: true }, ({ tx }) =>
        tx.lessonFeedback.update({
          where: { id: row.id },
          data: { lessonId: two.lesson.id },
        }),
      ),
    );
    expect(errorText(move)).toMatch(/IMMUTABLE|immutable/);
    // Đã gửi phải có đủ bản gửi (check `feedback_sent`).
    const halfSent = await rejects(() =>
      teacherTransaction(teacherActor(a), { write: true }, ({ tx }) =>
        tx.lessonFeedback.update({
          where: { id: row.id },
          data: { sentAt: new Date(), sendCount: 1 },
        }),
      ),
    );
    expect(errorText(halfSent)).toContain("feedback_sent");
  });

  it("phiên bản hiện tại phải thuộc tài liệu và đã xác minh", async () => {
    const one = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
    });
    const pending = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      assetStatus: "PENDING",
    });
    // Tệp chưa xác minh, và phiên bản của tài liệu khác.
    for (const [documentId, versionId] of [
      [pending.document.id, pending.version.id],
      [one.document.id, pending.version.id],
    ] as const) {
      const error = await rejects(() =>
        teacherTransaction(teacherActor(a), { write: true }, ({ tx }) =>
          tx.document.update({
            where: { id: documentId },
            data: { currentVersionId: versionId },
          }),
        ),
      );
      expect(errorText(error)).toContain(
        "M04_LINK_MISMATCH document.currentVersion",
      );
    }
  });
});

describe("projection học viên", () => {
  it("LIVE: thấy chia sẻ hiệu lực; không thấy thu hồi/hết hạn/chưa tới; ảnh nhật ký cũ không đọc được", async () => {
    const { classroom, user, membership } = await classWithStudent("live");
    const visible = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      name: "Bài đọc",
    });
    const revoked = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
    });
    const expired = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
    });
    const future = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
    });
    const hidden = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
    });
    const base = {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      classId: classroom.id,
    };
    const share = await m04Share(owner, {
      ...base,
      versionId: visible.version.id,
    });
    await m04Share(owner, {
      ...base,
      versionId: revoked.version.id,
      revoked: true,
    });
    await m04Share(owner, {
      ...base,
      versionId: expired.version.id,
      startsAt: new Date(Date.now() - 3_600_000),
      expiresAt: new Date(Date.now() - 60_000),
    });
    await m04Share(owner, {
      ...base,
      versionId: future.version.id,
      startsAt: new Date(Date.now() + 3_600_000),
    });
    const image = await m04Asset(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      purpose: "JOURNAL_IMAGE",
    });

    const view = await asStudent(user, async (tx) => ({
      access: await memberAccess(tx, membership.id),
      documents: await memberDocuments(tx, membership.id),
      canRead: {
        shared: await memberCanReadObject(tx, visible.asset.id, membership.id),
        revoked: await memberCanReadObject(tx, revoked.asset.id, membership.id),
        unshared: await memberCanReadObject(tx, hidden.asset.id, membership.id),
        image: await memberCanReadObject(tx, image.id, membership.id),
      },
    }));
    expect(view.access?.mode).toBe("LIVE");
    expect(view.documents.map((row) => row.shareId)).toEqual([share.id]);
    expect(view.documents[0]).toMatchObject({
      title: "Bài đọc",
      formatGroup: "PDF",
      allowDownload: true,
    });
    expect(view.canRead).toEqual({
      shared: true,
      revoked: false,
      unshared: false,
      // ADR 0013: ảnh nhật ký cũ không còn đường đọc cho học viên.
      image: false,
    });

    // Người khác (giáo viên B / học viên khác) không mượn membership này được.
    const stranger = await classWithStudent("stranger");
    const borrowed = await asStudent(stranger.user, (tx) =>
      memberDocuments(tx, membership.id),
    );
    expect(borrowed).toEqual([]);
  });

  it("SNAPSHOT chỉ thấy mục đã chốt; RESULTS_ONLY, WITHDRAWN, workspace khóa: không thấy", async () => {
    const completedAt = new Date("2026-03-01T00:00:00Z");
    const snapshot = await classWithStudent("snap", [
      { toStatus: "COMPLETED", at: completedAt },
    ]);
    const base = {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      classId: snapshot.classroom.id,
    };
    await owner.completionSnapshot.create({
      data: {
        workspaceId: a.workspaceId,
        membershipId: snapshot.membership.id,
        completedAt,
        mode: "MATERIALS_AND_RESULTS",
      },
    });
    const kept = await m04Document(owner, base);
    const later = await m04Document(owner, base);
    const keptShare = await m04Share(owner, {
      ...base,
      versionId: kept.version.id,
    });
    await m04Share(owner, { ...base, versionId: later.version.id });
    await recordCompletionMaterial(owner, {
      workspaceId: a.workspaceId,
      classId: snapshot.classroom.id,
      completedAt,
      items: [
        { kind: "DOCUMENT", shareId: keptShare.id, versionId: kept.version.id },
      ],
    });
    const snapView = await asStudent(snapshot.user, async (tx) => ({
      access: await memberAccess(tx, snapshot.membership.id),
      documents: await memberDocuments(tx, snapshot.membership.id),
      later: await memberCanReadObject(
        tx,
        later.asset.id,
        snapshot.membership.id,
      ),
    }));
    expect(snapView.access?.mode).toBe("SNAPSHOT");
    expect(snapView.documents.map((row) => row.shareId)).toEqual([
      keptShare.id,
    ]);
    expect(snapView.later).toBe(false);

    const resultsOnly = await classWithStudent("res", [
      { toStatus: "COMPLETED", at: completedAt },
    ]);
    await owner.completionSnapshot.create({
      data: {
        workspaceId: a.workspaceId,
        membershipId: resultsOnly.membership.id,
        completedAt,
        mode: "RESULTS_ONLY",
      },
    });
    const withdrawn = await classWithStudent("wd", [
      { toStatus: "WITHDRAWN", at: completedAt },
    ]);
    for (const ctx of [resultsOnly, withdrawn]) {
      const document = await m04Document(owner, {
        workspaceId: a.workspaceId,
        teacherId: a.userId,
      });
      await m04Share(owner, {
        workspaceId: a.workspaceId,
        teacherId: a.userId,
        classId: ctx.classroom.id,
        versionId: document.version.id,
      });
      const view = await asStudent(ctx.user, async (tx) => ({
        access: await memberAccess(tx, ctx.membership.id),
        documents: await memberDocuments(tx, ctx.membership.id),
      }));
      expect(view.access?.mode).toBe("NONE");
      expect(view.documents).toEqual([]);
    }

    // Workspace khóa (Q12): học viên không đọc được nữa.
    const locked = await classWithStudent("lock");
    const document = await m04Document(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
    });
    await m04Share(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      classId: locked.classroom.id,
      versionId: document.version.id,
    });
    await owner.workspace.update({
      where: { id: a.workspaceId },
      data: { status: "LOCKED" },
    });
    try {
      const view = await asStudent(locked.user, async (tx) => ({
        access: await memberAccess(tx, locked.membership.id),
        documents: await memberDocuments(tx, locked.membership.id),
      }));
      expect(view.access?.mode).toBe("NONE");
      expect(view.documents).toEqual([]);
    } finally {
      await owner.workspace.update({
        where: { id: a.workspaceId },
        data: { status: "ACTIVE" },
      });
    }
  });
});

describe("F-06: xóa buổi nháp", () => {
  it("buổi có nhận xét hoặc tài liệu gắn buổi thì LESSON_HAS_DEPENDENTS", async () => {
    const classroom = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const draft = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: classroom.id,
      teacherId: a.userId,
      startsAt: new Date("2030-05-01T12:00:00Z"),
      status: "DRAFT",
    });
    await feedbackOn(classroom.id, draft.id);
    const blocked = (await rejects(() =>
      deleteDraftLesson(teacherActor(a), draft.id, {
        expectedVersion: draft.version,
      }),
    )) as { code?: string; details?: Record<string, unknown> };
    expect(blocked.code).toBe("LESSON_HAS_DEPENDENTS");
    expect(blocked.details).toMatchObject({ feedback: 1 });

    const empty = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: classroom.id,
      teacherId: a.userId,
      startsAt: new Date("2030-05-08T12:00:00Z"),
      status: "DRAFT",
    });
    await expect(
      deleteDraftLesson(teacherActor(a), empty.id, {
        expectedVersion: empty.version,
      }),
    ).resolves.toMatchObject({ deleted: true });
  });

  it("xóa nhiều: giữ lại buổi có phụ thuộc, xóa các buổi còn lại", async () => {
    const classroom = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const [withFeedback, free1, free2] = await Promise.all(
      ["2030-06-01", "2030-06-08", "2030-06-15"].map((day) =>
        m03Lesson(owner, {
          workspaceId: a.workspaceId,
          classId: classroom.id,
          teacherId: a.userId,
          startsAt: new Date(`${day}T12:00:00Z`),
          status: "DRAFT",
        }),
      ),
    );
    await feedbackOn(classroom.id, withFeedback!.id);
    const result = await deleteDraftLessons(teacherActor(a), {
      lessons: [withFeedback!, free1!, free2!].map((row) => ({
        id: row.id,
        expectedVersion: row.version,
      })),
    });
    expect(result.deleted.sort()).toEqual([free1!.id, free2!.id].sort());
    expect(result.kept).toEqual([
      { id: withFeedback!.id, code: withFeedback!.code },
    ]);
    const left = await owner.lesson.findMany({
      where: { classId: classroom.id },
      select: { id: true },
    });
    expect(left.map((row) => row.id)).toEqual([withFeedback!.id]);
  });
});
