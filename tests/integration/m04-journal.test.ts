import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createJournal,
  deleteJournal,
  getJournal,
  getStudentJournals,
  publishJournal,
  publishDueJournals,
  runLessonHooks,
  saveJournalDraft,
  scheduleJournal,
  startJournalEdit,
  teacherTransaction,
  provisionTeacher,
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
import { m04Asset, m04Document } from "../support/m04-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
let lessonDay = 0;
let teacher: { userId: string; workspaceId: string };
const actor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const draft = (title: string) => ({
  title,
  summary: "Tóm tắt",
  objectives: null,
  body: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "你好" }] }],
  },
  keyPoints: null,
  review: null,
  vocabulary: [],
  grammar: [],
});

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("journal"),
      phoneE164: `+849${String(Date.now()).slice(-6)}01`,
      workspaceName: `M04 journal ${suffix}`,
      workspaceSlug: `it-journal-${suffix}`,
    },
  );
});
afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

async function lesson() {
  const classroom = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: tag(),
  });
  const row = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId: classroom.id,
    teacherId: teacher.userId,
    startsAt: new Date(Date.UTC(2026, 0, 1 + lessonDay++, 12)),
    status: "COMPLETED",
  });
  return { classroom, row };
}

describe("M04 nhật ký", () => {
  it("gửi lại cùng Idempotency-Key không tạo hoặc đăng hai lần", async () => {
    const { row } = await lesson();
    const key = `journal-create-${tag()}`;
    const first = await createJournal(
      actor(),
      row.id,
      {},
      { idempotencyKey: key },
    );
    const repeated = await createJournal(
      actor(),
      row.id,
      {},
      { idempotencyKey: key },
    );
    expect(repeated).toEqual(first);
    expect(await owner.journal.count({ where: { lessonId: row.id } })).toBe(1);
    await saveJournalDraft(actor(), first.id, {
      expectedVersion: 0,
      draft: draft("Một lần"),
    });
    const publishKey = `journal-publish-${tag()}`;
    const published = await publishJournal(
      actor(),
      first.id,
      { expectedVersion: 0 },
      { idempotencyKey: publishKey },
    );
    const retried = await publishJournal(
      actor(),
      first.id,
      { expectedVersion: 0 },
      { idempotencyKey: publishKey },
    );
    expect(retried).toEqual(published);
    expect((await getJournal(actor(), first.id)).version).toBe(1);
  });

  it("xóa nháp đánh dấu ảnh không còn tham chiếu là ORPHANED", async () => {
    const { row } = await lesson();
    const created = await createJournal(actor(), row.id);
    const asset = await m04Asset(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      purpose: "JOURNAL_IMAGE",
    });
    await owner.journalImage.create({
      data: {
        workspaceId: teacher.workspaceId,
        journalId: created.id,
        assetId: asset.id,
        createdById: teacher.userId,
      },
    });
    await deleteJournal(actor(), created.id, 0);
    expect(
      (await owner.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } }))
        .status,
    ).toBe("ORPHANED");
  });

  it("hai tab lưu cùng version: đúng một tab nhận JOURNAL_DRAFT_STALE", async () => {
    const { row } = await lesson();
    const created = await createJournal(actor(), row.id);
    const result = await Promise.allSettled([
      saveJournalDraft(actor(), created.id, {
        expectedVersion: 0,
        draft: draft("Tab A"),
      }),
      saveJournalDraft(actor(), created.id, {
        expectedVersion: 0,
        draft: draft("Tab B"),
      }),
    ]);
    expect(result.filter((item) => item.status === "fulfilled")).toHaveLength(
      1,
    );
    const rejected = result.find((item) => item.status === "rejected");
    expect(rejected).toMatchObject({ reason: { code: "JOURNAL_DRAFT_STALE" } });
  });

  it("lớp đã kết thúc chỉ cho sửa sai có lý do, không thêm tài liệu", async () => {
    const { classroom, row } = await lesson();
    const created = await createJournal(actor(), row.id);
    await saveJournalDraft(actor(), created.id, {
      expectedVersion: 0,
      draft: draft("Bản gốc"),
    });
    const first = await publishJournal(actor(), created.id, {
      expectedVersion: 0,
    });
    await owner.classroom.update({
      where: { id: classroom.id },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        completionMode: "RESULTS_ONLY",
      },
    });
    await startJournalEdit(actor(), created.id, first.version);
    await expect(
      saveJournalDraft(actor(), created.id, {
        expectedVersion: 0,
        draft: draft("Bản sửa"),
      }),
    ).rejects.toMatchObject({ code: "JOURNAL_NOT_PUBLISHABLE" });
    await saveJournalDraft(actor(), created.id, {
      expectedVersion: 0,
      draft: draft("Bản sửa"),
      correctionReason: "Sửa lỗi chính tả",
    });
    await expect(
      publishJournal(actor(), created.id, { expectedVersion: 2 }),
    ).rejects.toMatchObject({ code: "JOURNAL_NOT_PUBLISHABLE" });
    const corrected = await publishJournal(actor(), created.id, {
      expectedVersion: 2,
      correctionReason: "Sửa lỗi chính tả",
      notify: false,
    });
    expect(corrected.status).toBe("PUBLISHED");
  });

  it("hàm hẹn giờ đăng một lần khi tới hạn; bản hẹn lỗi được hủy và báo lý do", async () => {
    const firstLesson = await lesson();
    const first = await createJournal(actor(), firstLesson.row.id);
    await saveJournalDraft(actor(), first.id, {
      expectedVersion: 0,
      draft: draft("Hẹn đăng"),
    });
    await scheduleJournal(actor(), first.id, {
      expectedVersion: 0,
      scheduledPublishAt: new Date(Date.now() + 60_000).toISOString(),
    });
    await owner.journal.update({
      where: { id: first.id },
      data: {
        scheduledPublishAt: new Date(Date.now() - 1000),
      },
    });
    const [a, b] = await Promise.all([
      publishDueJournals({ now: new Date(), limit: 10 }),
      publishDueJournals({ now: new Date(), limit: 10 }),
    ]);
    expect(a.published + b.published).toBe(1);
    expect((await getJournal(actor(), first.id)).status).toBe("PUBLISHED");

    const secondLesson = await lesson();
    const second = await createJournal(actor(), secondLesson.row.id);
    const document = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
    });
    await saveJournalDraft(actor(), second.id, {
      expectedVersion: 0,
      draft: draft("Hẹn lỗi"),
      attachments: [
        { kind: "DOCUMENT", versionId: document.version.id, position: 0 },
      ],
    });
    await scheduleJournal(actor(), second.id, {
      expectedVersion: 0,
      scheduledPublishAt: new Date(Date.now() + 60_000).toISOString(),
      confirmShareVersionIds: [document.version.id],
    });
    await owner.journal.update({
      where: { id: second.id },
      data: {
        scheduledPublishAt: new Date(Date.now() - 1000),
      },
    });
    await owner.mediaAsset.update({
      where: { id: document.asset.id },
      data: { status: "TRASHED", trashedAt: new Date() },
    });
    const failed = await publishDueJournals({ now: new Date(), limit: 10 });
    expect(failed.failed).toBe(1);
    const after = await getJournal(actor(), second.id);
    expect(after.scheduledPublishAt).toBeNull();
    expect(after.status).toBe("DRAFT");
  });

  it("đăng với tài liệu READY cần xác nhận chia sẻ; học viên chỉ thấy bản đăng", async () => {
    const { classroom, row } = await lesson();
    const { user, student } = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix,
      name: `hv${tag()}`,
      code: `HV${tag()}`,
    });
    const membership = await m03Membership(owner, {
      workspaceId: teacher.workspaceId,
      classId: classroom.id,
      studentId: student.id,
      joinedAt: new Date("2025-12-01T00:00:00Z"),
    });
    const document = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
    });
    const created = await createJournal(actor(), row.id);
    await saveJournalDraft(actor(), created.id, {
      expectedVersion: 0,
      draft: draft("Bài học 你好"),
      attachments: [
        { kind: "DOCUMENT", versionId: document.version.id, position: 0 },
      ],
    });
    const studentActor = {
      id: user.id,
      role: "STUDENT" as const,
      requestId: ids.requestId,
    };
    expect(await getStudentJournals(studentActor, membership.id)).toHaveLength(
      0,
    );
    await expect(
      publishJournal(actor(), created.id, { expectedVersion: 0 }),
    ).rejects.toMatchObject({ code: "SHARES_CONFIRMATION_REQUIRED" });
    await publishJournal(actor(), created.id, {
      expectedVersion: 0,
      confirmShareVersionIds: [document.version.id],
    });
    const visible = await getStudentJournals(studentActor, membership.id);
    expect(visible).toHaveLength(1);
    expect(visible[0]).toMatchObject({ title: "Bài học 你好" });
    expect(Object.keys(visible[0]!)).not.toContain("privateNote");
    const internal = await getJournal(actor(), created.id);
    expect(internal.publishedRevision?.attachments[0]?.shareId).toBeTruthy();
  });

  it("hủy buổi đồng thời với đăng không để bản đăng còn hiệu lực", async () => {
    const { row } = await lesson();
    const created = await createJournal(actor(), row.id);
    await saveJournalDraft(actor(), created.id, {
      expectedVersion: 0,
      draft: draft("Buổi hủy"),
    });
    await Promise.allSettled([
      publishJournal(actor(), created.id, { expectedVersion: 0 }),
      teacherTransaction(
        actor(),
        { write: true },
        async ({ tx, workspaceId }) => {
          await tx.lesson.update({
            where: { id: row.id },
            data: {
              status: "CANCELLED",
              cancelledAt: new Date("2026-01-02T00:00:00Z"),
              cancelReason: "Thử nghiệm",
            },
          });
          await runLessonHooks(
            {
              tx,
              workspaceId,
              now: new Date("2026-01-02T00:00:00Z"),
              actorId: teacher.userId,
              requestId: ids.requestId,
            },
            { kind: "cancelled", lessonIds: [row.id] },
          );
        },
      ),
    ]);
    const journal = await getJournal(actor(), created.id);
    expect(journal.status).not.toBe("PUBLISHED");
  });
});
