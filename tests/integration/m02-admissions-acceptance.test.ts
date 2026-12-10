import { randomUUID } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  acceptInvitation,
  activateStudentFromInvitation,
  addStudentsToClass,
  listAddableStudents,
  approveApplication,
  completeClass,
  completeClassImageUpload,
  createClassImageUpload,
  exportApplicationsCsv,
  getApplication,
  getAdmissionOverview,
  getPublicClass,
  getWaitlist,
  issueClassInvitations,
  listApplications,
  listAdmissionHistory,
  listMyApplications,
  listMyClasses,
  reissueInvitation,
  listNotifications,
  M02_LINK,
  m02ClassImageJob,
  m02EmailForOutbox,
  m02EmailsForOutbox,
  m02NotificationsForOutbox,
  m02TokenLink,
  openInvitationLink,
  provisionTeacher,
  rateKeys,
  readNotifications,
  reorderWaitlist,
  reopenClass,
  resendInvitation,
  runM02AdmissionSweep,
  runM02ClassImageJob,
  runM02StaleApplicationReminders,
  runM02StaleWaitlistReminders,
  runM02UsageReconciliation,
  submitPublicApplication,
  updateAdmissionSettings,
  verifyApplication,
  publishFormVersion,
  reconcileClassroomUsage,
  sha256,
} from "@qllh/services";
import { defaultAdmissionFormConfig } from "@qllh/domain";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";

/*
 * Nghiệm thu tuyển sinh M02 (thiết kế mục 14–15): AT-010–013, phần tuyển
 * sinh của AT-004/005/035/036, worker ảnh lớp, email/thông báo khi kết thúc
 * lớp, nhắc hằng ngày, đối soát usage và API thông báo. PostgreSQL + RLS thật;
 * mọi email là example.invalid chứa `suffix`; dữ liệu tự dọn.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const ip = `it-acc-${suffix}`;
let seq = 0;
const phone = () =>
  `+848${String(Date.now()).slice(-6)}${String(seq++ % 100).padStart(2, "0")}`;
const usedEmails: string[] = [];
const email = (name: string) => {
  const value = ids.email(`acc-${name}`);
  usedEmails.push(value);
  return value;
};
const consent = { confirmFee: true, acceptTerms: true };

type Teacher = { userId: string; workspaceId: string; slug: string };
let a: Teacher;
let b: Teacher;
const actorOf = (t: Teacher) => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});

const actor = () => actorOf(a);

const storage = new S3Client({
  endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? "",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "",
  },
});
const bucket = process.env.S3_BUCKET ?? "qllh-private";
const objectKeys: string[] = [];

async function openClass(t: Teacher, capacity: number, name = "") {
  const n = String(seq++).padStart(3, "0");
  const course = await owner.course.create({
    data: {
      workspaceId: t.workspaceId,
      code: `KH${n}`,
      name: `Khóa ${suffix}-${n}`,
      normalizedName: `khóa ${suffix}-${n}`,
      searchText: `khoa ${suffix}`,
      createdById: t.userId,
    },
  });
  const classroom = await owner.classroom.create({
    data: {
      workspaceId: t.workspaceId,
      courseId: course.id,
      code: `L${n}`,
      name: name || `Lớp ${suffix}-${n}`,
      normalizedName: (name || `lớp ${suffix}-${n}`).toLowerCase(),
      searchText: `lop ${suffix}`,
      capacity,
      mode: "ONLINE",
      timezone: "Asia/Ho_Chi_Minh",
      status: "ACTIVE",
      baseFee: 900_000n,
      createdById: t.userId,
    },
  });
  // Lớp tạo thẳng bằng owner: tăng classCount để usage khớp nguồn.
  await owner.workspaceUsage.update({
    where: { workspaceId: t.workspaceId },
    data: { classCount: { increment: 1 }, courseCount: { increment: 1 } },
  });
  await updateAdmissionSettings(actorOf(t), classroom.id, {
    admissionStatus: "OPEN",
    opensAt: null,
    closesAt: null,
    publicEnabled: true,
    seatDisplay: "EXACT",
    showFee: true,
    expectedVersion: classroom.version,
  });
  return owner.classroom.findUniqueOrThrow({ where: { id: classroom.id } });
}

async function latestEvent(type: string, match: string) {
  const [event] = await owner.$queryRaw<
    { id: string; type: string; payload: unknown; attempts: number }[]
  >`SELECT id, type, payload, attempts FROM "OutboxEvent"
    WHERE type = ${type} AND payload::text LIKE ${"%" + match + "%"}
    ORDER BY "occurredAt" DESC LIMIT 1`;
  if (event)
    // Không để worker Docker (nếu đang chạy) phát trùng sự kiện của test.
    await owner.outboxEvent.update({
      where: { id: event.id },
      data: { publishedAt: new Date() },
    });
  return event ?? null;
}

/** Email M02 mới nhất theo loại sự kiện + id, như worker sẽ dựng. */
async function mailFor(type: string, id: string) {
  const event = await latestEvent(type, id);
  if (!event) return null;
  const mail = await m02EmailForOutbox(event);
  if (!mail?.tokenRef) return mail;
  const href = m02TokenLink(
    event.type,
    mail.tokenRef.subjectId,
    mail.tokenRef.version,
  );
  return { ...mail, text: mail.text.replace(M02_LINK, href ?? "") };
}

const tokenOf = (mail: { text: string } | null) => {
  const match = mail?.text.match(/token=([^\s]+)/);
  if (!match) throw new Error("no token in mail");
  return decodeURIComponent(match[1]);
};

async function submit(
  t: Teacher,
  classCode: string,
  who: string,
  extra: Record<string, unknown> = {},
) {
  const form = await getPublicClass(t.slug, classCode, ids.requestId);
  const address = email(who);
  const result = await submitPublicApplication(
    t.slug,
    classCode,
    {
      formVersionId: form.form!.id,
      name: `Học viên ${who}`,
      email: address,
      phoneE164: phone(),
      acceptTerms: true,
      ...extra,
    },
    { ip, requestId: ids.requestId },
  );
  const application = await owner.application.findFirst({
    where: { workspaceId: t.workspaceId, emailNormalized: address },
    orderBy: { submittedAt: "desc" },
  });
  return { result, application, address };
}

async function submitAndVerify(
  t: Teacher,
  classCode: string,
  who: string,
  extra: Record<string, unknown> = {},
) {
  const { application, address } = await submit(t, classCode, who, extra);
  const mail = await mailFor(
    "m02.application.verification_requested",
    application!.id,
  );
  const verified = await verifyApplication(tokenOf(mail), ids.requestId);
  return { ...verified, applicationId: application!.id, address };
}

async function studentFromInvitation(
  invitationId: string,
  address: string,
  locale: "vi" | "en" | "zh-CN" = "vi",
) {
  const mail = await mailFor("m02.invitation.issued", invitationId);
  const token = tokenOf(mail);
  const opened = await openInvitationLink(token, ids.requestId);
  expect(opened.next).toBe("CREATE_ACCOUNT");
  const { userId } = await activateStudentFromInvitation({
    token,
    name: "Học viên Thử",
    phoneE164: phone(),
    passwordHash: "integration-test-not-a-real-hash",
    locale,
    timezone: "Asia/Ho_Chi_Minh",
    requestId: ids.requestId,
  });
  return {
    id: userId,
    role: "STUDENT" as const,
    email: address,
    requestId: ids.requestId,
  };
}

async function inviteOne(t: Teacher, classId: string, who: string) {
  const { results } = await issueClassInvitations(actorOf(t), classId, {
    recipients: [{ email: email(who) }],
  });
  expect(results[0].outcome).toBe("ISSUED");
  return owner.invitation.findFirstOrThrow({
    where: { workspaceId: t.workspaceId, code: results[0].code! },
  });
}

/** Giả lập thời gian trôi cho cột bất biến (chỉ trong test, transaction owner). */
async function backdateInvitation(invitationId: string) {
  const past = new Date(Date.now() - 1000);
  await owner.$transaction([
    owner.$executeRaw`SET LOCAL session_replication_role = replica`,
    owner.invitation.update({
      where: { id: invitationId },
      data: { issuedAt: new Date(past.getTime() - 60_000), expiresAt: past },
    }),
    owner.seatHold.updateMany({
      where: { invitationId },
      data: { expiresAt: past },
    }),
  ]);
}

function png(size: number) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, 90)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array(size).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function provision(name: string): Promise<Teacher> {
  const adminId = await fixtureAdmin(suffix);
  const slug = `it-acc-${name}-${suffix}`;
  const t = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: email(`teacher-${name}`),
      phoneE164: phone(),
      workspaceName: `Nghiệm thu ${name} ${suffix}`,
      workspaceSlug: slug,
    },
  );
  return { ...t, slug };
}

beforeAll(async () => {
  a = await provision("a");
  b = await provision("b");
});

afterAll(async () => {
  for (const t of [a, b])
    if (t)
      await owner.classroom.updateMany({
        where: { workspaceId: t.workspaceId },
        data: { imageAssetId: null },
      });
  for (const key of objectKeys)
    await storage
      .send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
      .catch(() => undefined);
  await owner.mediaAsset.deleteMany({
    where: {
      workspaceId: { in: [a, b].filter(Boolean).map((t) => t.workspaceId) },
    },
  });
  await owner.rateLimit.deleteMany({
    where: {
      key: {
        in: [
          rateKeys.ip(ip),
          ...usedEmails.flatMap((value) => [
            rateKeys.email(value),
            rateKeys.access(value),
          ]),
        ],
      },
    },
  });
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M02 worker", () => {
  async function uploadClassImage(classId: string, bytes: Buffer) {
    const reserved = await createClassImageUpload(actor(), classId, {
      originalName: "class.png",
      extension: "png",
      declaredMime: "image/png",
      bytes: bytes.length,
    });
    const put = await fetch(reserved.uploadUrl, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: new Uint8Array(bytes),
    });
    expect(put.ok).toBe(true);
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: reserved.id },
    });
    objectKeys.push(asset.objectKey);
    await completeClassImageUpload(actor(), classId, reserved.id);
    const event = await latestEvent("m02.class.image_uploaded", reserved.id);
    expect(event).not.toBeNull();
    return { assetId: reserved.id, event: event! };
  }

  it("routes m02.class.image_uploaded to the class image queue → READY", async () => {
    const classroom = await openClass(a, 5);
    const { assetId, event } = await uploadClassImage(classroom.id, png(20));
    const job = m02ClassImageJob(event);
    expect(job).toEqual({
      assetId,
      ownerUserId: a.userId,
      ownerRole: "TEACHER",
      workspaceId: a.workspaceId,
      classId: classroom.id,
    });
    // Sự kiện khác không sinh job ảnh lớp.
    expect(m02ClassImageJob({ ...event, type: "m02.class.updated" })).toBe(
      null,
    );
    expect(await runM02ClassImageJob(job)).toBe(true);
    // Retry sau khi xong: không làm gì thêm.
    expect(await runM02ClassImageJob(job)).toBe(true);
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: assetId },
    });
    if (asset.derivedObjectKey) objectKeys.push(asset.derivedObjectKey);
    expect(asset.status).toBe("READY");
    expect(
      (await owner.classroom.findUniqueOrThrow({ where: { id: classroom.id } }))
        .imageAssetId,
    ).toBe(assetId);
  });

  it("rejects a forged image through the same job", async () => {
    const classroom = await openClass(a, 5);
    const { assetId, event } = await uploadClassImage(
      classroom.id,
      Buffer.from("not an image"),
    );
    const job = m02ClassImageJob(event);
    await expect(runM02ClassImageJob(job)).rejects.toBeTruthy();
    expect(
      (await owner.mediaAsset.findUniqueOrThrow({ where: { id: assetId } }))
        .status,
    ).toBe("REJECTED");
    // pg-boss retry: ảnh đã REJECTED nên lần sau không ném lỗi nữa.
    await expect(runM02ClassImageJob(job)).resolves.toBe(true);
    // Payload thiếu chủ sở hữu bị bỏ qua.
    await expect(runM02ClassImageJob({ assetId })).resolves.toBe(false);
  });

  it("emails and notifies people cancelled by class completion (three locales, deduped)", async () => {
    const classroom = await openClass(a, 5, `Lớp kết thúc ${suffix}`);
    // Người có tài khoản: đơn (en) → duyệt → tạo Student → lời mời còn PENDING.
    const withAccount = await submitAndVerify(a, classroom.code, "end-en", {
      locale: "en",
    });
    const issued = await approveApplication(
      actor(),
      withAccount.applicationId,
      {},
    );
    const student = await studentFromInvitation(
      issued.invitationId,
      withAccount.address,
    );
    // Khách: đơn zh-CN đang chờ; lời mời trực tiếp (không rõ locale).
    const guest = await submitAndVerify(a, classroom.code, "end-zh", {
      locale: "zh-CN",
    });
    const direct = await inviteOne(a, classroom.id, "end-direct");
    // Đơn chưa xác minh: không gửi email tới địa chỉ chưa được xác nhận.
    await submit(a, classroom.code, "end-unverified");

    const fresh = await owner.classroom.findUniqueOrThrow({
      where: { id: classroom.id },
    });
    await completeClass(actor(), classroom.id, {
      completionMode: "RESULTS_ONLY",
      confirm: true,
      expectedVersion: fresh.version,
    });
    const event = await latestEvent("m02.class.completed", classroom.id);
    expect(event).not.toBeNull();

    const emails = await m02EmailsForOutbox(event!);
    const byTo = new Map(emails.map((mail) => [mail.to, mail]));
    expect([...byTo.keys()].sort()).toEqual(
      [withAccount.address, guest.address, direct.emailNormalized].sort(),
    );
    expect(byTo.get(withAccount.address)!.subject).toContain("has ended");
    expect(byTo.get(withAccount.address)!.subject).not.toContain("đã kết thúc");
    expect(byTo.get(guest.address)!.subject).toContain("已结课");
    const unknown = byTo.get(direct.emailNormalized)!;
    expect(unknown.subject).toContain("kết thúc");
    expect(unknown.subject).toContain("has ended");
    expect(unknown.subject).toContain("已结课");
    for (const mail of emails) {
      expect(mail.text).toContain(classroom.name);
      expect(mail.text).not.toMatch(/token=|CLASS_COMPLETED/);
    }

    expect(await m02NotificationsForOutbox(event!)).toBe(1);
    // Phát lại cùng sự kiện: không tạo thông báo trùng.
    expect(await m02NotificationsForOutbox(event!)).toBe(0);
    const inbox = await listNotifications(student, {});
    expect(inbox.items).toHaveLength(1);
    expect(inbox.items[0]).toMatchObject({
      kind: "class_completed_cancelled",
      params: { className: classroom.name },
      readAt: null,
    });
    const opened = await readNotifications(student, { id: inbox.items[0].id });
    expect(opened.href).toBe("/hocvien/lop-hoc");
  });

  it("notifies only students completed in this run, dedupes delivery, then notifies again after reopening", async () => {
    const classroom = await openClass(a, 5);
    const activeInvite = await inviteOne(a, classroom.id, "completed-active");
    const active = await studentFromInvitation(
      activeInvite.id,
      activeInvite.emailNormalized,
      "en",
    );
    const joined = await acceptInvitation(active, activeInvite.id);
    // Cùng email còn đơn đang xử lý: lần kết thúc chỉ gửi một thư trung tính.
    await submit(a, classroom.code, "completed-overlap", {
      email: active.email,
    });
    const overlap = await owner.application.findFirstOrThrow({
      where: {
        workspaceId: a.workspaceId,
        classId: classroom.id,
        emailNormalized: active.email,
      },
      orderBy: { submittedAt: "desc" },
    });
    await verifyApplication(
      tokenOf(
        await mailFor("m02.application.verification_requested", overlap.id),
      ),
      ids.requestId,
    );
    const leftInvite = await inviteOne(a, classroom.id, "completed-left");
    const left = await studentFromInvitation(
      leftInvite.id,
      leftInvite.emailNormalized,
      "zh-CN",
    );
    const leftMembership = await acceptInvitation(left, leftInvite.id);
    await owner.membership.update({
      where: { id: leftMembership.membershipId },
      data: { status: "WITHDRAWN", endedAt: new Date(Date.now() - 60_000) },
    });

    let current = await owner.classroom.findUniqueOrThrow({
      where: { id: classroom.id },
    });
    await completeClass(actor(), classroom.id, {
      completionMode: "RESULTS_ONLY",
      confirm: true,
      expectedVersion: current.version,
    });
    const first = await latestEvent("m02.class.completed", classroom.id);
    expect(first).not.toBeNull();
    expect(
      (await owner.application.findUniqueOrThrow({ where: { id: overlap.id } }))
        .status,
    ).toBe("CANCELLED");
    const emails = await m02EmailsForOutbox(first!);
    expect(emails.map((mail) => mail.to)).toEqual([active.email]);
    expect(emails[0].subject).toContain("has ended");
    expect(emails[0].subject).not.toContain("đã kết thúc");
    expect(emails[0].text).not.toMatch(/https?:\/\/|CLASS_COMPLETED/);
    expect(await m02NotificationsForOutbox(first!)).toBe(1);
    expect(await m02NotificationsForOutbox(first!)).toBe(0);
    const inbox = await listNotifications(active, {});
    const notice = inbox.items.find((item) => item.kind === "class_completed");
    expect(notice).toMatchObject({ params: { className: classroom.name } });
    expect((await readNotifications(active, { id: notice!.id })).href).toBe(
      "/hocvien/lop-hoc",
    );
    expect(
      (await listNotifications(left, {})).items.some(
        (item) => item.kind === "class_completed",
      ),
    ).toBe(false);

    await owner.emailDelivery.create({
      data: {
        outboxEventId: first!.id,
        templateKey: first!.type,
        recipientHash: sha256(active.email),
        recipientMask: "test***@example.invalid",
        status: "SENT",
      },
    });
    expect(await m02EmailsForOutbox(first!)).toEqual([]);

    current = await owner.classroom.findUniqueOrThrow({
      where: { id: classroom.id },
    });
    await reopenClass(actor(), classroom.id, {
      membershipIds: [joined.membershipId],
      reason: "Tiếp tục học",
      expectedVersion: current.version,
    });
    current = await owner.classroom.findUniqueOrThrow({
      where: { id: classroom.id },
    });
    await completeClass(actor(), classroom.id, {
      completionMode: "RESULTS_ONLY",
      confirm: true,
      expectedVersion: current.version,
    });
    const second = await latestEvent("m02.class.completed", classroom.id);
    expect(second?.id).not.toBe(first!.id);
    expect((await m02EmailsForOutbox(second!)).map((mail) => mail.to)).toEqual([
      active.email,
    ]);
    expect(await m02NotificationsForOutbox(second!)).toBe(1);
    expect(await m02EmailsForOutbox(first!)).toEqual([]);
    expect(await m02NotificationsForOutbox(first!)).toBe(0);
  });

  it("uses all three locales when a completed student's profile locale is unavailable", async () => {
    const classroom = await openClass(a, 2);
    const invite = await inviteOne(a, classroom.id, "completed-no-profile");
    const student = await studentFromInvitation(
      invite.id,
      invite.emailNormalized,
      "vi",
    );
    await acceptInvitation(student, invite.id);
    await owner.userProfile.delete({ where: { userId: student.id } });
    const current = await owner.classroom.findUniqueOrThrow({
      where: { id: classroom.id },
    });
    await completeClass(actor(), classroom.id, {
      completionMode: "RESULTS_ONLY",
      confirm: true,
      expectedVersion: current.version,
    });
    const event = await latestEvent("m02.class.completed", classroom.id);
    const mail = (await m02EmailsForOutbox(event!))[0];
    expect(mail.to).toBe(student.email);
    expect(mail.subject).toContain("đã kết thúc");
    expect(mail.subject).toContain("has ended");
    expect(mail.subject).toContain("已结课");
  });

  it("sends one daily digest per workspace for stale applications and waitlists", async () => {
    const classroom = await openClass(a, 1);
    const first = await submitAndVerify(a, classroom.code, "stale-1");
    await approveApplication(actor(), first.applicationId, {});
    const waiting = await submitAndVerify(a, classroom.code, "stale-2");
    expect(waiting.status).toBe("WAITLISTED");
    const other = await openClass(a, 3);
    const pending = await submitAndVerify(a, other.code, "stale-3");
    const old = new Date(Date.now() - 31 * 86400_000);
    await owner.application.update({
      where: { id: pending.applicationId },
      data: { verifiedAt: old },
    });
    await owner.waitlistEntry.updateMany({
      where: { applicationId: waiting.applicationId },
      data: { joinedAt: old },
    });

    const now = new Date();
    const date = now.toISOString().slice(0, 10);
    expect(await runM02StaleApplicationReminders(now)).toBeGreaterThanOrEqual(
      1,
    );
    expect(await runM02StaleWaitlistReminders(now)).toBeGreaterThanOrEqual(1);
    // Chạy lại trong cùng ngày: dedupe theo workspace + ngày.
    await runM02StaleApplicationReminders(now);
    await runM02StaleWaitlistReminders(now);
    for (const [type, prefix, kind] of [
      [
        "m02.application.stale_reminder",
        "application-stale",
        "application_stale",
      ],
      ["m02.waitlist.stale_reminder", "waitlist-stale", "waitlist_stale"],
    ] as const) {
      const events = await owner.outboxEvent.findMany({
        where: { dedupeKey: `${prefix}:${a.workspaceId}:${date}` },
      });
      expect(events).toHaveLength(1);
      expect(events[0].type).toBe(type);
      expect(events[0].payload).toMatchObject({
        workspaceId: a.workspaceId,
        count: 1,
        date,
      });
      await owner.outboxEvent.update({
        where: { id: events[0].id },
        data: { publishedAt: new Date() },
      });
      expect(await m02NotificationsForOutbox(events[0])).toBe(1);
      const inbox = await listNotifications(actor(), {});
      const digest = inbox.items.find((item) => item.kind === kind);
      expect(digest?.params.count).toBe(1);
      const opened = await readNotifications(actor(), { id: digest!.id });
      expect(opened.href).toBe("/giaovien/tuyen-sinh");
    }
    // Workspace B không có đơn treo: không nhận gì.
    expect(
      await owner.outboxEvent.count({
        where: { dedupeKey: { contains: b.workspaceId } },
      }),
    ).toBe(0);
  });

  it("corrects studentCount drift under the coordinator lock and audits it (Y1)", async () => {
    const only = { workspaceIds: [a.workspaceId] };
    // Lần đầu đưa bộ đếm về đúng (giữ chỗ sau lần nhận lời cuối có thể đã làm lệch).
    await runM02UsageReconciliation(new Date(), only);
    const correct = (
      await owner.workspaceUsage.findUniqueOrThrow({
        where: { workspaceId: a.workspaceId },
      })
    ).studentCount;
    expect((await runM02UsageReconciliation(new Date(), only)).drifts).toEqual(
      [],
    );
    await owner.workspaceUsage.update({
      where: { workspaceId: a.workspaceId },
      data: { studentCount: correct + 7 },
    });
    const result = await runM02UsageReconciliation(new Date(), only);
    expect(result).toEqual({
      checked: 1,
      drifts: [
        {
          workspaceId: a.workspaceId,
          field: "studentCount",
          recorded: correct + 7,
          actual: correct,
        },
      ],
    });
    expect(
      (
        await owner.workspaceUsage.findUniqueOrThrow({
          where: { workspaceId: a.workspaceId },
        })
      ).studentCount,
    ).toBe(correct);
    const audit = await owner.auditEvent.findFirstOrThrow({
      where: {
        action: "m02.usage.reconciled",
        workspaceId: a.workspaceId,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(audit.before).toEqual({ studentCount: correct + 7 });
    expect(audit.after).toEqual({ studentCount: correct });
    // Chạy lại: không còn gì để sửa.
    expect((await runM02UsageReconciliation(new Date(), only)).drifts).toEqual(
      [],
    );
  });

  it("corrects courseCount/classCount in a workspace that never had invitations or applications", async () => {
    const c = await provision("usage");
    const only = { workspaceIds: [c.workspaceId] };
    const real = await reconcileClassroomUsage(c.workspaceId);
    await owner.workspaceUsage.update({
      where: { workspaceId: c.workspaceId },
      data: {
        courseCount: real.courseCount.actual + 2,
        classCount: real.classCount.actual + 3,
      },
    });
    const result = await runM02UsageReconciliation(new Date(), only);
    expect(result.checked).toBe(1);
    expect(result.drifts).toEqual([
      {
        workspaceId: c.workspaceId,
        field: "courseCount",
        recorded: real.courseCount.actual + 2,
        actual: real.courseCount.actual,
      },
      {
        workspaceId: c.workspaceId,
        field: "classCount",
        recorded: real.classCount.actual + 3,
        actual: real.classCount.actual,
      },
    ]);
    const after = await reconcileClassroomUsage(c.workspaceId);
    expect(after.courseCount.stored).toBe(real.courseCount.actual);
    expect(after.classCount.stored).toBe(real.classCount.actual);
    // Không sửa workspace ngoài danh sách được chỉ định.
    expect(result.drifts.every((d) => d.workspaceId === c.workspaceId)).toBe(
      true,
    );
  });
});

describe("M02 notifications API", () => {
  it("lets only the owner read/mark and rechecks access when opening (NOTIFY-005)", async () => {
    const classroom = await openClass(a, 2);
    const verified = await submitAndVerify(a, classroom.code, "notify");
    const event = await latestEvent(
      "m02.application.verified",
      verified.applicationId,
    );
    expect(await m02NotificationsForOutbox(event!)).toBe(1);
    const page = await listNotifications(actor(), { limit: 1 });
    const item = page.items[0];
    expect(item.kind).toBe("application_new");
    expect(item.params.className).toBe(classroom.name);
    expect(page.unread).toBeGreaterThanOrEqual(1);
    // Không lộ id đối tượng trong DTO.
    expect(JSON.stringify(item)).not.toContain(verified.applicationId);

    // Giáo viên B không thấy, không đánh dấu được thông báo của A.
    expect(
      (await listNotifications(actorOf(b), {})).items.map((row) => row.id),
    ).not.toContain(item.id);
    await expect(
      readNotifications(actorOf(b), { id: item.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(
      (await readNotifications(actorOf(b), { ids: [item.id] })).updated,
    ).toBe(0);
    expect(
      (await owner.notification.findUniqueOrThrow({ where: { id: item.id } }))
        .readAt,
    ).toBeNull();

    // Mở: đánh dấu đã đọc + còn quyền → đường dẫn.
    const opened = await readNotifications(actor(), { id: item.id });
    expect(opened).toEqual({ updated: 1, href: "/giaovien/tuyen-sinh" });
    // Thông báo trỏ sang đối tượng ngoài quyền (workspace khác) → không có href.
    const foreign = await openClass(b, 1);
    const forged = await owner.notification.create({
      data: {
        userId: a.userId,
        workspaceId: b.workspaceId,
        category: "ADMISSION",
        kind: "waitlist_seat_available",
        targetType: "Classroom",
        targetId: foreign.id,
        params: { classId: foreign.id },
        outboxEventId: `forged-${suffix}`,
      },
    });
    const listed = (await listNotifications(actor(), {})).items.find(
      (row) => row.id === forged.id,
    );
    // Tên lớp ngoài quyền không lộ qua params.
    expect(listed?.params.className).toBeNull();
    expect((await readNotifications(actor(), { id: forged.id })).href).toBe(
      null,
    );

    // Đánh dấu tất cả.
    await readNotifications(actor(), { all: true });
    expect((await listNotifications(actor(), {})).unread).toBe(0);
    await expect(
      listNotifications(actor(), { cursor: "not-a-cursor" }),
    ).rejects.toMatchObject({ code: "INVALID_CURSOR" });
  });
});

describe("M02 admissions acceptance", () => {
  it("AT-010: guests must verify, admission open/close, form snapshot, no account from an application", async () => {
    const classroom = await openClass(a, 3);
    const users = await owner.user.count();
    const { application } = await submit(a, classroom.code, "at10-guest");
    expect(application!.status).toBe("UNVERIFIED");
    // Chưa xác minh: không có trong danh sách xét, không duyệt/giữ chỗ được.
    const list = await listApplications(actor(), { classId: classroom.id });
    expect(list.items.map((row) => row.id)).not.toContain(application!.id);
    await expect(
      approveApplication(actor(), application!.id, {}),
    ).rejects.toBeTruthy();
    expect(
      await owner.seatHold.count({ where: { classId: classroom.id } }),
    ).toBe(0);

    const verified = await submitAndVerify(a, classroom.code, "at10-ok");
    const oldVersion = (
      await owner.application.findUniqueOrThrow({
        where: { id: verified.applicationId },
      })
    ).formVersionId;
    // Sửa form → đơn cũ giữ phiên bản cũ.
    await publishFormVersion(actor(), classroom.id, {
      config: {
        ...defaultAdmissionFormConfig,
        customQuestions: [{ id: "q1", label: "Mục tiêu?", required: false }],
      },
    });
    const page = await getPublicClass(a.slug, classroom.code, ids.requestId);
    expect(page.form!.id).not.toBe(oldVersion);
    expect(
      (
        await owner.application.findUniqueOrThrow({
          where: { id: verified.applicationId },
        })
      ).formVersionId,
    ).toBe(oldVersion);

    // Đóng tuyển thủ công: trang không nhận đơn nhưng vẫn xử lý đơn cũ.
    const current = await owner.classroom.findUniqueOrThrow({
      where: { id: classroom.id },
    });
    await updateAdmissionSettings(actor(), classroom.id, {
      admissionStatus: "CLOSED",
      opensAt: null,
      closesAt: null,
      publicEnabled: true,
      seatDisplay: "EXACT",
      showFee: true,
      expectedVersion: current.version,
    });
    expect(
      (await getPublicClass(a.slug, classroom.code, ids.requestId))
        .acceptingApplications,
    ).toBe(false);
    await expect(
      submit(a, classroom.code, "at10-closed"),
    ).rejects.toMatchObject({ code: "ADMISSION_CLOSED" });
    const issued = await approveApplication(
      actor(),
      verified.applicationId,
      {},
    );
    expect(issued.code).toMatch(/^LM/);
    // Theo lịch: cửa sổ đã qua → không nhận đơn.
    const again = await owner.classroom.findUniqueOrThrow({
      where: { id: classroom.id },
    });
    await updateAdmissionSettings(actor(), classroom.id, {
      admissionStatus: "OPEN",
      opensAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
      closesAt: new Date(Date.now() - 3600_000).toISOString(),
      publicEnabled: true,
      seatDisplay: "EXACT",
      showFee: true,
      expectedVersion: again.version,
    });
    expect(
      (await getPublicClass(a.slug, classroom.code, ids.requestId))
        .acceptingApplications,
    ).toBe(false);
    // Không có tài khoản nào được tạo từ đơn.
    expect(await owner.user.count()).toBe(users);
  });

  it("AT-011: two invites for the last of 20 seats → one hold; repeated accept → one membership/receivable", async () => {
    const classroom = await openClass(a, 20);
    const { results } = await issueClassInvitations(actor(), classroom.id, {
      recipients: Array.from({ length: 19 }, (_, i) => ({
        email: email(`at11-${i}`),
      })),
    });
    expect(results.every((row) => row.outcome === "ISSUED")).toBe(true);
    const race = await Promise.allSettled([
      issueClassInvitations(actor(), classroom.id, {
        recipients: [{ email: email("at11-x") }],
      }),
      issueClassInvitations(actor(), classroom.id, {
        recipients: [{ email: email("at11-y") }],
      }),
    ]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      await owner.seatHold.count({
        where: { classId: classroom.id, status: "HELD" },
      }),
    ).toBe(20);

    const invitation = await owner.invitation.findFirstOrThrow({
      where: { classId: classroom.id, emailNormalized: email("at11-0") },
    });
    const student = await studentFromInvitation(
      invitation.id,
      invitation.emailNormalized,
    );
    const accepted = await Promise.all([
      acceptInvitation(student, invitation.id, consent),
      acceptInvitation(student, invitation.id, consent),
    ]);
    expect(accepted[0].membershipId).toBe(accepted[1].membershipId);
    expect(
      await owner.membership.count({ where: { classId: classroom.id } }),
    ).toBe(1);
    expect(
      await owner.receivable.count({
        where: { membershipId: accepted[0].membershipId },
      }),
    ).toBe(1);
    // Hold → membership: vẫn 20 chỗ bị chiếm, không đếm đôi.
    const held = await owner.seatHold.count({
      where: { classId: classroom.id, status: "HELD" },
    });
    expect(held + 1).toBe(20);
    await expect(
      issueClassInvitations(actor(), classroom.id, {
        recipients: [{ email: email("at11-z") }],
      }),
    ).rejects.toMatchObject({ code: "CLASS_FULL" });
  });

  it("snapshots the fee policy and choice on invitations and receivables (Q14/Q15)", async () => {
    const classroom = await openClass(a, 5);
    const packages = [
      { sessions: 10, discountPercent: 5, name: "" },
      { sessions: 20, discountPercent: 10, name: "Gói lớn" },
    ];
    const sessionPolicy = {
      unit: "SESSION",
      timing: "PREPAID",
      cycle: "END_OF_MONTH",
      cycleSessions: null,
      packages,
      renewAtRemaining: 2,
      absence: "NOT_CHARGED",
      dueDays: null,
    };
    await owner.classroom.update({
      where: { id: classroom.id },
      data: {
        baseFee: 200_000n,
        feeUnit: "SESSION",
        feePolicy: sessionPolicy,
      },
    });
    // Không chọn: mặc định gói đầu tiên. Chọn sai gói → FEE_CHOICE_INVALID.
    const invitation = await inviteOne(a, classroom.id, "fee-unit");
    expect(invitation).toMatchObject({
      feeSnapshot: 200_000n,
      feeUnit: "SESSION",
      feePolicy: sessionPolicy,
      feeChoice: { plan: "PACKAGE", packageIndex: 0 },
      feeReason: null,
    });
    await expect(
      issueClassInvitations(actor(), classroom.id, {
        recipients: [{ email: email("fee-bad") }],
        feeChoice: { plan: "PACKAGE", packageIndex: 5 },
      }),
    ).rejects.toMatchObject({ code: "FEE_CHOICE_INVALID" });
    const { results } = await issueClassInvitations(actor(), classroom.id, {
      recipients: [{ email: email("fee-unit-accept") }],
      feeChoice: { plan: "PACKAGE", packageIndex: 1 },
    });
    const toAccept = await owner.invitation.findFirstOrThrow({
      where: { workspaceId: a.workspaceId, code: results[0].code! },
    });
    expect(toAccept.feeChoice).toEqual({ plan: "PACKAGE", packageIndex: 1 });

    // Lớp đổi sang theo tháng: lời mời đã phát hành giữ nguyên chính sách.
    await owner.classroom.update({
      where: { id: classroom.id },
      data: {
        baseFee: 900_000n,
        feeUnit: "MONTH",
        feePolicy: {
          unit: "MONTH",
          timing: "POSTPAID",
          period: "CALENDAR",
          dueDays: null,
        },
      },
    });
    await expect(
      owner.invitation.update({
        where: { id: invitation.id },
        data: { feeChoice: { plan: "POSTPAID" } },
      }),
    ).rejects.toThrow(/M02_IMMUTABLE_COLUMN/);

    // Phát hành lại giữ chính sách và lựa chọn của lời mời cũ.
    const reissued = await reissueInvitation(actor(), invitation.id, {
      email: invitation.emailNormalized,
      reason: "Gửi lại địa chỉ",
    });
    const replacement = await owner.invitation.findUniqueOrThrow({
      where: { id: reissued.invitationId },
    });
    expect(replacement).toMatchObject({
      feeSnapshot: 200_000n,
      feeUnit: "SESSION",
      feePolicy: sessionPolicy,
      feeChoice: { plan: "PACKAGE", packageIndex: 0 },
    });

    // Lời mời mới theo chính sách hiện tại của lớp; theo tháng không có lựa chọn.
    const fresh = await inviteOne(a, classroom.id, "fee-unit-new");
    expect(fresh).toMatchObject({
      feeSnapshot: 900_000n,
      feeUnit: "MONTH",
      feeChoice: null,
    });

    // Nhận lời sau khi lớp đã đổi: khoản phải thu theo bản chụp của lời mời.
    const student = await studentFromInvitation(
      toAccept.id,
      toAccept.emailNormalized,
    );
    const { membershipId } = await acceptInvitation(
      student,
      toAccept.id,
      consent,
    );
    const receivable = await owner.receivable.findFirstOrThrow({
      where: { membershipId },
    });
    expect(receivable).toMatchObject({
      originalFee: 200_000n,
      feeUnit: "SESSION",
      feePolicy: sessionPolicy,
      feeChoice: { plan: "PACKAGE", packageIndex: 1 },
    });
    const mine = await listMyClasses(student);
    expect(mine.find((row) => row.membershipId === membershipId)).toMatchObject(
      {
        feeUnit: "SESSION",
        feeChoice: { plan: "PACKAGE", packageIndex: 1 },
      },
    );
  });

  it("AT-012: resend keeps the deadline, old link dies, other account refused, expiry without worker", async () => {
    const classroom = await openClass(a, 1);
    const invitation = await inviteOne(a, classroom.id, "at12");
    const firstMail = await mailFor("m02.invitation.issued", invitation.id);
    const oldToken = tokenOf(firstMail);
    // Bỏ qua thời gian chờ gửi lại 60 giây (chỉ trong test).
    await owner.invitation.update({
      where: { id: invitation.id },
      data: { lastSentAt: new Date(Date.now() - 120_000) },
    });
    const resent = await resendInvitation(actor(), invitation.id);
    expect(resent.expiresAt.getTime()).toBe(invitation.expiresAt.getTime());
    const resentMail = await mailFor("m02.invitation.resent", invitation.id);
    const newToken = tokenOf(resentMail);
    await expect(
      openInvitationLink(oldToken, ids.requestId),
    ).rejects.toBeTruthy();
    expect((await openInvitationLink(newToken, ids.requestId)).next).toBe(
      "CREATE_ACCOUNT",
    );
    const { userId: holderId } = await activateStudentFromInvitation({
      token: newToken,
      name: "Học viên hết hạn",
      phoneE164: phone(),
      passwordHash: "integration-test-not-a-real-hash",
      locale: "vi",
      timezone: "Asia/Ho_Chi_Minh",
      requestId: ids.requestId,
    });
    const holder = {
      id: holderId,
      role: "STUDENT" as const,
      email: invitation.emailNormalized,
      requestId: ids.requestId,
    };

    // Tài khoản email khác không nhận được lời mời này.
    const otherInvite = await openClass(a, 1);
    const other = await inviteOne(a, otherInvite.id, "at12-other");
    const stranger = await studentFromInvitation(
      other.id,
      other.emailNormalized,
    );
    await expect(
      acceptInvitation(stranger, invitation.id, consent),
    ).rejects.toMatchObject({ status: 404 });

    // Quá hạn khi worker không chạy: không nhận được, chỗ trả về logic.
    await backdateInvitation(invitation.id);
    await expect(
      acceptInvitation(holder, invitation.id, consent),
    ).rejects.toMatchObject({ code: "INVITATION_EXPIRED" });
    const next = await inviteOne(a, classroom.id, "at12-next");
    expect(next.status).toBe("PENDING");
    expect(
      (
        await owner.invitation.findUniqueOrThrow({
          where: { id: invitation.id },
        })
      ).status,
    ).toBe("EXPIRED");
  });

  it("AT-013: FIFO waitlist, reorder with reason + audit, bypass reason, seat frees → notice only, own position", async () => {
    const classroom = await openClass(a, 1);
    const seated = await submitAndVerify(a, classroom.code, "at13-0");
    const first = await approveApplication(actor(), seated.applicationId, {});
    const w = [];
    for (const who of ["at13-1", "at13-2", "at13-3"])
      w.push(await submitAndVerify(a, classroom.code, who));
    expect(w.map((row) => row.status)).toEqual([
      "WAITLISTED",
      "WAITLISTED",
      "WAITLISTED",
    ]);
    const queue = await getWaitlist(actor(), classroom.id);
    expect(queue.map((row) => row.applicationId)).toEqual(
      w.map((row) => row.applicationId),
    );

    await expect(
      reorderWaitlist(actor(), classroom.id, {
        entryId: queue[2].entryId,
        afterEntryId: null,
      }),
    ).rejects.toBeTruthy();
    await reorderWaitlist(actor(), classroom.id, {
      entryId: queue[2].entryId,
      afterEntryId: null,
      reason: "Ưu tiên học viên cũ",
    });
    expect(
      (await getWaitlist(actor(), classroom.id)).map(
        (row) => row.applicationId,
      ),
    ).toEqual([w[2], w[0], w[1]].map((row) => row.applicationId));
    expect(
      await owner.auditEvent.count({
        where: {
          workspaceId: a.workspaceId,
          action: "m02.waitlist.reordered",
        },
      }),
    ).toBeGreaterThanOrEqual(1);

    // Giải phóng chỗ: chỉ có sự kiện thông báo, không tự mời người chờ.
    const invitationsBefore = await owner.invitation.count({
      where: { classId: classroom.id },
    });
    await backdateInvitation(first.invitationId);
    await runM02AdmissionSweep();
    expect(
      await owner.invitation.count({ where: { classId: classroom.id } }),
    ).toBe(invitationsBefore);
    expect(
      await owner.outboxEvent.count({
        where: {
          type: "m02.waitlist.seat_available",
          payload: { path: ["classId"], equals: classroom.id },
        },
      }),
    ).toBeGreaterThanOrEqual(1);

    // Mời trực tiếp khi còn người chờ: bắt buộc lý do.
    await expect(
      issueClassInvitations(actor(), classroom.id, {
        recipients: [{ email: email("at13-direct") }],
      }),
    ).rejects.toMatchObject({ code: "WAITLIST_BYPASS_REASON_REQUIRED" });
    const bypass = await issueClassInvitations(actor(), classroom.id, {
      recipients: [{ email: email("at13-direct") }],
      waitlistBypassReason: "Học viên được giới thiệu",
    });
    expect(bypass.results[0].outcome).toBe("ISSUED");
  });

  it("AT-013: a student sees only their own waitlist position", async () => {
    const classroom = await openClass(a, 1);
    const seated = await inviteOne(a, classroom.id, "pos-0");
    expect(seated.status).toBe("PENDING");
    const guest = await submitAndVerify(a, classroom.code, "pos-1");
    expect(guest.status).toBe("WAITLISTED");
    // Học viên có tài khoản (từ lời mời lớp khác) gửi đơn vào lớp đầy.
    const other = await openClass(a, 1);
    const inv = await inviteOne(a, other.id, "pos-2");
    const student = await studentFromInvitation(inv.id, inv.emailNormalized);
    await owner.application.create({
      data: {
        workspaceId: a.workspaceId,
        classId: classroom.id,
        formVersionId: (
          await getPublicClass(a.slug, classroom.code, ids.requestId)
        ).form!.id,
        userId: student.id,
        emailNormalized: student.email,
        name: "Học viên pos-2",
        phoneE164: phone(),
        searchText: "pos-2",
        privacyVersion: "test",
        termsAcceptedAt: new Date(),
        status: "WAITLISTED",
        code: `DK9${String(seq++).padStart(3, "0")}`,
        verifiedAt: new Date(),
      },
    });
    const mine = await owner.application.findFirstOrThrow({
      where: { userId: student.id, classId: classroom.id },
    });
    await owner.waitlistEntry.create({
      data: {
        workspaceId: a.workspaceId,
        classId: classroom.id,
        applicationId: mine.id,
        positionKey: 999_999_999n,
      },
    });
    const view = await listMyApplications(student);
    expect(view).toHaveLength(1);
    expect(view[0]).toMatchObject({ id: mine.id, waitlistPosition: 2 });
    expect(JSON.stringify(view)).not.toContain(guest.address);
  });

  it("AT-004: another teacher or a non-member student gets 404 without payload", async () => {
    const classroom = await openClass(a, 2);
    const verified = await submitAndVerify(a, classroom.code, "at04");
    const issued = await approveApplication(
      actor(),
      verified.applicationId,
      {},
    );
    await expect(
      getApplication(actorOf(b), verified.applicationId),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      approveApplication(actorOf(b), verified.applicationId, {}),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      resendInvitation(actorOf(b), issued.invitationId),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      issueClassInvitations(actorOf(b), classroom.id, {
        recipients: [{ email: email("at04-x") }],
      }),
    ).rejects.toMatchObject({ status: 404 });
    // Học viên không có membership: lớp không xuất hiện; đơn của người khác không thấy.
    const other = await openClass(a, 1);
    const inv = await inviteOne(a, other.id, "at04-student");
    const student = await studentFromInvitation(inv.id, inv.emailNormalized);
    expect(await listMyClasses(student)).toEqual([]);
    expect(await listMyApplications(student)).toEqual([]);
    await expect(
      acceptInvitation(student, issued.invitationId, consent),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("AT-005: a locked workspace hides admissions and blocks accept; expiry still runs; data kept", async () => {
    const t = await provision("locked");
    const classroom = await openClass(t, 2);
    const inv = await inviteOne(t, classroom.id, "at05");
    const student = await studentFromInvitation(inv.id, inv.emailNormalized);
    const late = await inviteOne(t, classroom.id, "at05-late");
    await owner.workspace.update({
      where: { id: t.workspaceId },
      data: { status: "LOCKED" },
    });
    try {
      const page = await getPublicClass(
        t.slug,
        classroom.code,
        ids.requestId,
      ).catch(() => null);
      expect(page?.acceptingApplications ?? false).toBe(false);
      await expect(
        acceptInvitation(student, inv.id, consent),
      ).rejects.toMatchObject({ code: "WORKSPACE_LOCKED" });
      await expect(
        issueClassInvitations(actorOf(t), classroom.id, {
          recipients: [{ email: email("at05-new") }],
        }),
      ).rejects.toMatchObject({ code: "WORKSPACE_LOCKED" });
      await backdateInvitation(late.id);
      await runM02AdmissionSweep();
      expect(
        (await owner.invitation.findUniqueOrThrow({ where: { id: late.id } }))
          .status,
      ).toBe("EXPIRED");
      expect(
        (await owner.invitation.findUniqueOrThrow({ where: { id: inv.id } }))
          .status,
      ).toBe("PENDING");
    } finally {
      await owner.workspace.update({
        where: { id: t.workspaceId },
        data: { status: "ACTIVE" },
      });
    }
  });

  it("one-tap join: accepting needs no fee/terms ticks and still records the join", async () => {
    // Quyết định chủ dự án 09/12/2026: bấm "Vào lớp" là đồng ý, không còn ô xác nhận.
    const classroom = await openClass(a, 1);
    const inv = await inviteOne(a, classroom.id, "at35");
    const student = await studentFromInvitation(inv.id, inv.emailNormalized);
    const joined = await acceptInvitation(student, inv.id);
    expect(joined.classId).toBe(classroom.id);
    expect(
      await owner.consentRecord.count({
        where: { invitationId: inv.id, purpose: "CLASS_ENROLMENT" },
      }),
    ).toBe(1);
    // Payload cũ (client trước đây) vẫn được nhận và vẫn idempotent.
    await expect(
      acceptInvitation(student, inv.id, consent),
    ).resolves.toMatchObject({ membershipId: joined.membershipId });
  });

  it("teacher adds existing students straight into a new class (no accept step)", async () => {
    const first = await openClass(a, 5);
    const inv = await inviteOne(a, first.id, "existing");
    const student = await studentFromInvitation(inv.id, inv.emailNormalized);
    await acceptInvitation(student, inv.id);
    const known = await owner.workspaceStudent.findFirstOrThrow({
      where: { workspaceId: a.workspaceId, userId: student.id },
    });

    const second = await openClass(a, 1);
    const candidates = await listAddableStudents(actor(), second.id);
    expect(candidates.map((row) => row.id)).toContain(known.id);
    // Học viên đang ở lớp đầu thì không hiện trong danh sách thêm của lớp đó.
    expect(
      (await listAddableStudents(actor(), first.id)).map((row) => row.id),
    ).not.toContain(known.id);
    // Giáo viên khác không thấy học viên của workspace này.
    await expect(listAddableStudents(actorOf(b), second.id)).rejects.toThrow();

    const { results } = await addStudentsToClass(actor(), second.id, {
      studentIds: [known.id, "missing-student-id"],
    });
    expect(results).toEqual([
      { studentId: known.id, outcome: "ADDED", code: known.code },
      { studentId: "missing-student-id", outcome: "NOT_FOUND" },
    ]);
    const membership = await owner.membership.findFirstOrThrow({
      where: { classId: second.id, studentId: known.id },
      include: { invitation: true, receivable: true, changes: true },
    });
    expect(membership.status).toBe("ACTIVE");
    expect(membership.invitation).toMatchObject({
      status: "ACCEPTED",
      source: "EXISTING_STUDENT",
    });
    expect(membership.receivable?.originalFee).toBe(900_000n);
    expect(membership.changes[0]?.source).toBe("TEACHER_ADDED");
    // Giáo viên thêm thì không ghi đồng ý thay học viên.
    expect(
      await owner.consentRecord.count({
        where: { invitationId: membership.invitationId },
      }),
    ).toBe(0);
    // Học viên nhận thư "đã vào lớp", không nhận thư lời mời; giáo viên không bị báo lại.
    expect(
      await mailFor("m02.invitation.issued", membership.invitationId!),
    ).toBeNull();
    const accepted = await latestEvent(
      "m02.invitation.accepted",
      membership.invitationId!,
    );
    expect((await m02EmailForOutbox(accepted!))?.to).toBe(inv.emailNormalized);
    expect(await m02NotificationsForOutbox(accepted!)).toBe(0);
    await expect(listMyClasses(student)).resolves.toHaveLength(2);

    // Lớp 1 chỗ đã đủ: thêm người nữa báo CLASS_FULL; thêm lại báo lỗi đã trong lớp.
    const otherInv = await inviteOne(a, first.id, "existing-2");
    const other = await studentFromInvitation(
      otherInv.id,
      otherInv.emailNormalized,
    );
    await acceptInvitation(other, otherInv.id);
    const otherKnown = await owner.workspaceStudent.findFirstOrThrow({
      where: { workspaceId: a.workspaceId, userId: other.id },
    });
    await expect(
      addStudentsToClass(actor(), second.id, { studentIds: [otherKnown.id] }),
    ).rejects.toMatchObject({ code: "CLASS_FULL" });
    await expect(
      addStudentsToClass(actor(), second.id, { studentIds: [known.id] }),
    ).rejects.toMatchObject({ code: "ALREADY_MEMBER" });
  });

  it("AT-036: stored script text stays inert, CSV injection escaped, worker stays in its tenant", async () => {
    const classroom = await openClass(a, 3);
    const xss = `<script>alert(1)</script> ${suffix}`;
    const verified = await submitAndVerify(a, classroom.code, "at36", {
      name: '=HYPERLINK("http://x")',
      goals: xss,
    });
    const detail = await getApplication(actor(), verified.applicationId);
    // Lưu nguyên văn (UI React escape khi hiển thị), không chạy/biến đổi.
    expect(JSON.stringify(detail)).toContain("<script>alert(1)</script>");
    const csv = await exportApplicationsCsv(actor(), { classId: classroom.id });
    const body = typeof csv === "string" ? csv : (csv as { body: string }).body;
    expect(body).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(body).not.toMatch(/(^|,)"=HYPERLINK/m);

    // Sự kiện giả mạo trỏ đơn của A nhưng mang workspace B: RLS chặn đọc.
    const forged = {
      id: `forged-${suffix}`,
      type: "m02.application.verified",
      payload: {
        workspaceId: b.workspaceId,
        applicationId: verified.applicationId,
      },
    };
    expect(await m02EmailForOutbox(forged)).toBeNull();
    expect(
      await m02EmailsForOutbox({
        ...forged,
        type: "m02.class.completed",
        payload: { workspaceId: b.workspaceId, classId: classroom.id },
      }),
    ).toEqual([]);
  });
});

describe("M02 admissions overview and history", () => {
  it("counts each verified application once and isolates whitelisted audit data", async () => {
    const classroom = await openClass(a, 5);
    const verified = await submitAndVerify(
      a,
      classroom.code,
      "overview-verified",
    );
    await submit(a, classroom.code, "overview-unverified");
    const summary = await getAdmissionOverview(actor(), {
      classId: classroom.id,
    });
    expect(summary.totalApplications).toBe(1);
    expect(summary.applications.PENDING).toBe(1);
    expect(summary.enrolmentRate).toBe(0);

    const audit = await owner.auditEvent.create({
      data: {
        actorId: a.userId,
        action: "m02.application.rejected",
        targetType: "Application",
        targetId: verified.applicationId,
        workspaceId: a.workspaceId,
        requestId: ids.requestId,
        reason: "Lý do của giáo viên",
        before: { privateNote: "never-return-this" },
        after: { email: "never-return-this@example.invalid" },
        ipHash: "never-return-this",
        userAgent: "never-return-this",
      },
    });
    const own = await listAdmissionHistory(actor(), {
      classId: classroom.id,
      action: audit.action,
    });
    const item = own.items.find((row) => row.id === audit.id);
    expect(item).toMatchObject({
      code: expect.any(String),
      reason: "Lý do của giáo viên",
    });
    expect(JSON.stringify(item)).not.toContain("never-return-this");
    const another = await owner.auditEvent.create({
      data: {
        actorId: a.userId,
        action: audit.action,
        targetType: "Application",
        targetId: verified.applicationId,
        workspaceId: a.workspaceId,
        requestId: ids.requestId,
      },
    });
    const first = await listAdmissionHistory(actor(), {
      classId: classroom.id,
      action: audit.action,
      limit: 1,
    });
    const second = await listAdmissionHistory(actor(), {
      classId: classroom.id,
      action: audit.action,
      limit: 1,
      cursor: first.nextCursor!,
    });
    expect(new Set([first.items[0]?.id, second.items[0]?.id])).toEqual(
      new Set([audit.id, another.id]),
    );
    await expect(
      listAdmissionHistory(actor(), { cursor: "invalid" }),
    ).rejects.toMatchObject({ code: "INVALID_CURSOR" });
    const foreign = await listAdmissionHistory(actorOf(b), {
      action: audit.action,
    });
    expect(foreign.items.some((row) => row.id === audit.id)).toBe(false);
  });
});
