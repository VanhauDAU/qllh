import { randomUUID } from "node:crypto";
import sharp from "../../backend/services/node_modules/sharp";
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  completeClass,
  completeUpload,
  createUpload,
  createJournal,
  createJournalTemplate,
  deleteJournal,
  getJournal,
  getUploadStatus,
  getStudentJournals,
  publishJournal,
  publishDueJournals,
  processUploadedObject,
  runLessonHooks,
  saveJournalDraft,
  saveJournalPrivateNote,
  serveStudentJournalFile,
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
import { m04Asset, m04Document, m04Share } from "../support/m04-fixtures";
import {
  m04Bucket,
  m04Storage,
} from "../../backend/services/src/m04/storage/s3";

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
  if (teacher) {
    const listed = await m04Storage.send(
      new ListObjectsV2Command({
        Bucket: m04Bucket(),
        Prefix: `ws/${teacher.workspaceId}/`,
      }),
    );
    for (const item of listed.Contents ?? [])
      if (item.Key)
        await m04Storage.send(
          new DeleteObjectCommand({ Bucket: m04Bucket(), Key: item.Key }),
        );
  }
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
  it("B2: sao chép ảnh qua RustFS, hết quota không tạo nhật ký; ảnh nguồn ORPHANED vẫn sao chép được", async () => {
    const { classroom, row } = await lesson();
    const source = await createJournal(actor(), row.id);
    const png = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 3,
        background: "#ffffff",
      },
    })
      .png()
      .toBuffer();
    const asset = await m04Asset(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      purpose: "JOURNAL_IMAGE",
      bytes: png.length,
    });
    await m04Storage.send(
      new PutObjectCommand({
        Bucket: m04Bucket(),
        Key: asset.derivedObjectKey!,
        Body: png,
        ContentType: "image/png",
      }),
    );
    const image = await owner.journalImage.create({
      data: {
        workspaceId: teacher.workspaceId,
        journalId: source.id,
        assetId: asset.id,
        createdById: teacher.userId,
      },
    });
    await saveJournalDraft(actor(), source.id, {
      expectedVersion: 0,
      draft: {
        ...draft("Nguồn có ảnh"),
        body: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "你好" }] },
            { type: "image", attrs: { imageId: image.id } },
          ],
        },
      },
    });
    await owner.mediaAsset.update({
      where: { id: asset.id },
      data: { status: "ORPHANED" },
    });
    const target = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId: classroom.id,
      teacherId: teacher.userId,
      startsAt: new Date(Date.UTC(2026, 0, 1 + lessonDay++, 12)),
      status: "SCHEDULED",
    });
    const usage = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    const limit = await owner.workspaceLimit.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    await owner.workspaceLimit.update({
      where: { workspaceId: teacher.workspaceId },
      data: { storageBytes: usage.readyBytes + usage.reservedBytes },
    });
    await expect(
      createJournal(actor(), target.id, { sourceJournalId: source.id }),
    ).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    expect(await owner.journal.count({ where: { lessonId: target.id } })).toBe(
      0,
    );
    expect(
      (
        await owner.workspaceUsage.findUniqueOrThrow({
          where: { workspaceId: teacher.workspaceId },
        })
      ).reservedBytes,
    ).toBe(usage.reservedBytes);
    await owner.workspaceLimit.update({
      where: { workspaceId: teacher.workspaceId },
      data: { storageBytes: limit.storageBytes },
    });
    const copied = await createJournal(actor(), target.id, {
      sourceJournalId: source.id,
    });
    const copiedImage = await owner.journalImage.findFirstOrThrow({
      where: { journalId: copied.id },
      include: { asset: true },
    });
    expect(copiedImage.id).not.toBe(image.id);
    expect(copiedImage.asset.purpose).toBe("JOURNAL_IMAGE");
    expect(copiedImage.asset.status).toBe("READY");
    expect(
      (
        await m04Storage.send(
          new HeadObjectCommand({
            Bucket: m04Bucket(),
            Key: copiedImage.asset.derivedObjectKey!,
          }),
        )
      ).ContentLength,
    ).toBe(png.length);
    const detail = await getJournal(actor(), copied.id);
    expect(JSON.stringify(detail.draftRevision?.body)).toContain(
      copiedImage.id,
    );
    expect(JSON.stringify(detail.draftRevision?.body)).not.toContain(image.id);
  });

  it("ảnh thật qua RustFS, giới hạn 20 ảnh và quyền tệp học viên", async () => {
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
    const created = await createJournal(actor(), row.id);
    const png = await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#eeeeee" },
    })
      .png()
      .toBuffer();
    const ticket = await createUpload(actor(), {
      purpose: "JOURNAL_IMAGE",
      name: "bai-hoc.png",
      bytes: png.length,
      declaredMime: "image/png",
      context: { journalId: created.id },
    });
    const imageId = (await getUploadStatus(actor(), ticket.uploadId)).imageId!;
    expect(imageId).toBeTruthy();
    const body = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "你好" }] },
        { type: "image", attrs: { imageId } },
      ],
    };
    const allowed = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
    });
    const denied = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
    });
    for (const document of [allowed, denied])
      await m04Storage.send(
        new PutObjectCommand({
          Bucket: m04Bucket(),
          Key: document.asset.derivedObjectKey!,
          Body: Buffer.from("%PDF-1.4\n%%EOF"),
          ContentType: "application/pdf",
        }),
      );
    await m04Share(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      classId: classroom.id,
      versionId: allowed.version.id,
      allowDownload: true,
    });
    await m04Share(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      classId: classroom.id,
      versionId: denied.version.id,
      allowDownload: false,
    });
    await saveJournalDraft(actor(), created.id, {
      expectedVersion: 0,
      draft: { ...draft("Tệp thật"), body },
      attachments: [
        { kind: "DOCUMENT", versionId: allowed.version.id },
        { kind: "DOCUMENT", versionId: denied.version.id },
      ],
    });
    await expect(
      publishJournal(actor(), created.id, { expectedVersion: 0 }),
    ).rejects.toMatchObject({ code: "OBJECT_NOT_READY" });
    await expect(
      scheduleJournal(actor(), created.id, {
        expectedVersion: 0,
        scheduledPublishAt: new Date(Date.now() + 120_000).toISOString(),
      }),
    ).rejects.toMatchObject({ code: "OBJECT_NOT_READY" });
    expect(
      (
        await fetch(ticket.url!, {
          method: "PUT",
          headers: { "content-type": "image/png" },
          body: new Uint8Array(png),
        })
      ).ok,
    ).toBe(true);
    await completeUpload(actor(), ticket.uploadId, {});
    expect(
      await processUploadedObject({
        assetId: ticket.uploadId,
        workspaceId: teacher.workspaceId,
        requestId: ids.requestId,
      }),
    ).toMatchObject({ status: "READY" });
    const invalidBytes = Buffer.from("%PDF-1.4\n%%EOF");
    const invalid = await createUpload(actor(), {
      purpose: "JOURNAL_IMAGE",
      name: "sai-dinh-dang.png",
      bytes: invalidBytes.length,
      declaredMime: "image/png",
      context: { journalId: created.id },
    });
    expect(
      (
        await fetch(invalid.url!, {
          method: "PUT",
          headers: { "content-type": "image/png" },
          body: new Uint8Array(invalidBytes),
        })
      ).ok,
    ).toBe(true);
    await completeUpload(actor(), invalid.uploadId, {});
    expect(
      await processUploadedObject({
        assetId: invalid.uploadId,
        workspaceId: teacher.workspaceId,
        requestId: ids.requestId,
      }),
    ).toMatchObject({ status: "REJECTED" });
    expect(
      await owner.journalImage.count({
        where: { journalId: created.id, assetId: invalid.uploadId },
      }),
    ).toBe(0);
    for (let index = 0; index < 19; index++) {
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
    }
    await expect(
      createUpload(actor(), {
        purpose: "JOURNAL_IMAGE",
        name: "thu-21.png",
        bytes: png.length,
        declaredMime: "image/png",
        context: { journalId: created.id },
      }),
    ).rejects.toMatchObject({ code: "JOURNAL_CONTENT_INVALID" });
    await publishJournal(actor(), created.id, { expectedVersion: 0 });
    const studentActor = {
      id: user.id,
      role: "STUDENT" as const,
      requestId: ids.requestId,
    };
    const options = { mode: "inline" as const, range: null };
    expect(
      (
        await serveStudentJournalFile(
          studentActor,
          {
            membershipId: membership.id,
            journalId: created.id,
            assetId: imageId,
          },
          options,
        )
      ).kind,
    ).toBe("stream");
    expect(
      (
        await serveStudentJournalFile(
          studentActor,
          {
            membershipId: membership.id,
            journalId: created.id,
            assetId: allowed.asset.id,
          },
          { mode: "attachment", range: null },
        )
      ).kind,
    ).toBe("stream");
    await expect(
      serveStudentJournalFile(
        studentActor,
        {
          membershipId: membership.id,
          journalId: created.id,
          assetId: denied.asset.id,
        },
        { mode: "attachment", range: null },
      ),
    ).rejects.toMatchObject({ code: "SHARE_NOT_ALLOWED" });
    const otherClass = await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: tag(),
    });
    const otherMembership = await m03Membership(owner, {
      workspaceId: teacher.workspaceId,
      classId: otherClass.id,
      studentId: student.id,
      joinedAt: new Date("2025-12-01T00:00:00Z"),
    });
    await expect(
      serveStudentJournalFile(
        studentActor,
        {
          membershipId: otherMembership.id,
          journalId: created.id,
          assetId: imageId,
        },
        options,
      ),
    ).rejects.toMatchObject({ code: "FILE_NOT_FOUND", status: 404 });
    await owner.workspace.update({
      where: { id: teacher.workspaceId },
      data: { status: "LOCKED" },
    });
    try {
      await expect(
        serveStudentJournalFile(
          studentActor,
          {
            membershipId: membership.id,
            journalId: created.id,
            assetId: imageId,
          },
          options,
        ),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        startJournalEdit(actor(), created.id, 1),
      ).rejects.toMatchObject({ code: "WORKSPACE_LOCKED" });
    } finally {
      await owner.workspace.update({
        where: { id: teacher.workspaceId },
        data: { status: "ACTIVE" },
      });
    }
  });

  it("tạo từ mẫu và sao chép bản nháp giữ tài liệu READY, bỏ ghi chú riêng", async () => {
    const { classroom, row } = await lesson();
    const template = await createJournalTemplate(actor(), {
      name: "Mẫu chào hỏi",
      draft: draft("Từ mẫu"),
    });
    const fromTemplate = await createJournal(actor(), row.id, {
      templateId: template.id,
    });
    expect(
      (await getJournal(actor(), fromTemplate.id)).draftRevision?.title,
    ).toBe("Từ mẫu");
    const document = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
    });
    await saveJournalDraft(actor(), fromTemplate.id, {
      expectedVersion: 0,
      draft: draft("Nguồn"),
      attachments: [{ kind: "DOCUMENT", versionId: document.version.id }],
    });
    await saveJournalPrivateNote(actor(), fromTemplate.id, {
      expectedVersion: 0,
      evaluation: "Riêng tư",
      objectiveStatus: "DONE",
    });
    const targetLesson = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId: classroom.id,
      teacherId: teacher.userId,
      startsAt: new Date(Date.UTC(2026, 0, 1 + lessonDay++, 12)),
      status: "SCHEDULED",
    });
    const copy = await createJournal(actor(), targetLesson.id, {
      sourceJournalId: fromTemplate.id,
    });
    const detail = await getJournal(actor(), copy.id);
    expect(detail.draftRevision?.title).toBe("Nguồn");
    expect(detail.draftRevision?.attachments[0]).toMatchObject({
      versionId: document.version.id,
      shareId: null,
    });
    expect(detail.privateNote).toBeNull();
  });

  it("kết thúc lớp MATERIALS_AND_RESULTS giữ bản đăng trong CompletionMaterial", async () => {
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
    const journal = await createJournal(actor(), row.id);
    await saveJournalDraft(actor(), journal.id, {
      expectedVersion: 0,
      draft: draft("Bản giữ lại"),
    });
    await publishJournal(actor(), journal.id, { expectedVersion: 0 });
    // m03Class là fixture owner: cân bộ đếm như service tạo lớp trước khi gọi completeClass.
    await owner.workspaceUsage.update({
      where: { workspaceId: teacher.workspaceId },
      data: { classCount: { increment: 1 } },
    });
    await completeClass(actor(), classroom.id, {
      expectedVersion: classroom.version,
      completionMode: "MATERIALS_AND_RESULTS",
      confirm: true,
    });
    expect(
      await owner.completionMaterial.count({
        where: {
          classId: classroom.id,
          kind: "JOURNAL",
          journalId: journal.id,
        },
      }),
    ).toBe(1);
    const studentActor = {
      id: user.id,
      role: "STUDENT" as const,
      requestId: ids.requestId,
    };
    expect(
      (await getStudentJournals(studentActor, membership.id)).map(
        (item) => item.journalId,
      ),
    ).toContain(journal.id);
  });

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
    const latest = await getJournal(actor(), created.id);
    await saveJournalDraft(actor(), created.id, {
      expectedVersion: latest.draftRevision!.version,
      forkDraft: true,
      draft: draft("Bản của tôi"),
    });
    const after = await getJournal(actor(), created.id);
    expect(after.draftRevision?.title).toBe("Bản của tôi");
    expect(
      await owner.journalRevision.count({ where: { journalId: created.id } }),
    ).toBe(2);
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

  it("đổi buổi sang sau giờ hẹn xóa lịch và phát sự kiện báo giáo viên", async () => {
    const { row } = await lesson();
    const created = await createJournal(actor(), row.id);
    await saveJournalDraft(actor(), created.id, {
      expectedVersion: 0,
      draft: draft("Đổi lịch"),
    });
    await scheduleJournal(actor(), created.id, {
      expectedVersion: 0,
      scheduledPublishAt: new Date(Date.now() + 60_000).toISOString(),
    });
    await teacherTransaction(
      actor(),
      { write: true },
      async ({ tx, workspaceId }) => {
        const start = new Date(Date.now() + 120_000);
        await tx.lesson.update({
          where: { id: row.id },
          data: {
            startsAt: start,
            endsAt: new Date(start.getTime() + 90 * 60_000),
          },
        });
        await runLessonHooks(
          {
            tx,
            workspaceId,
            now: new Date(),
            actorId: teacher.userId,
            requestId: ids.requestId,
          },
          { kind: "rescheduled", lessonIds: [row.id] },
        );
      },
    );
    expect(
      (await getJournal(actor(), created.id)).scheduledPublishAt,
    ).toBeNull();
    expect(
      await owner.outboxEvent.count({
        where: {
          type: "m04.journal.schedule_failed",
          dedupeKey: { contains: created.id },
        },
      }),
    ).toBe(1);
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
