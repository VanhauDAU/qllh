import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  acceptInvitation,
  activateStudentFromInvitation,
  approveApplication,
  declineInvitation,
  getCurrentApplication,
  getPublicClass,
  issueClassInvitations,
  listApplications,
  listMyClasses,
  M02_LINK,
  m02EmailForOutbox,
  m02TokenLink,
  openApplicationAccess,
  openInvitationLink,
  provisionTeacher,
  rateKeys,
  readApplicantSession,
  reissueInvitation,
  requestApplicationAccessLink,
  revokeInvitation,
  runM02AdmissionSweep,
  submitPublicApplication,
  updateAdmissionSettings,
  verifyApplication,
  withdrawCurrentApplication,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";

/*
 * Tuyển sinh và lời mời M02 chạy thật trên PostgreSQL + RLS: gửi đơn công
 * khai → xác minh → duyệt → lời mời → tạo tài khoản Student → nhận lời; danh
 * sách chờ, liên kết xem đơn, hết hạn, thu hồi, tranh chấp chỗ cuối.
 * Mọi email là example.invalid chứa `suffix`; dữ liệu tự dọn.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const ip = `it-${suffix}`;
let seq = 0;
const phone = () =>
  `+849${String(Date.now()).slice(-6)}${String(seq++ % 100).padStart(2, "0")}`;
const usedEmails: string[] = [];
const email = (name: string) => {
  const value = ids.email(name);
  usedEmails.push(value);
  return value;
};

const consent = { confirmFee: true, acceptTerms: true };

type Teacher = { userId: string; workspaceId: string };
let t: Teacher;
let slug: string;
const actor = () => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});

async function openClass(capacity: number) {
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
      name: `Lớp ${suffix}-${n}`,
      normalizedName: `lớp ${suffix}-${n}`,
      searchText: `lop ${suffix}`,
      capacity,
      mode: "ONLINE",
      timezone: "Asia/Ho_Chi_Minh",
      status: "ACTIVE",
      baseFee: 1_500_000n,
      createdById: t.userId,
    },
  });
  await updateAdmissionSettings(actor(), classroom.id, {
    admissionStatus: "OPEN",
    opensAt: null,
    closesAt: null,
    publicEnabled: true,
    seatDisplay: "EXACT",
    showFee: true,
    expectedVersion: classroom.version,
  });
  return classroom;
}

/** Lấy email M02 mới nhất theo loại sự kiện + id, như worker sẽ dựng. */
async function mailFor(type: string, id: string) {
  const [event] = await owner.$queryRaw<
    { id: string; type: string; payload: unknown }[]
  >`SELECT id, type, payload FROM "OutboxEvent"
    WHERE type = ${type} AND payload::text LIKE ${"%" + id + "%"}
    ORDER BY "occurredAt" DESC LIMIT 1`;
  if (!event) return null;
  await owner.outboxEvent.update({
    where: { id: event.id },
    data: { publishedAt: new Date() },
  });
  // Giống job email: thay chỗ đặt bằng link dựng lúc gửi.
  const mail = await m02EmailForOutbox(event);
  if (!mail?.tokenRef) return mail;
  // Quy tắc F-01: nội dung đưa vào job email không chứa mã thô.
  expect(mail.text).toContain(M02_LINK);
  expect(mail.text).not.toMatch(/token=/);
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

async function submit(classCode: string, who: string) {
  const form = await getPublicClass(slug, classCode, ids.requestId);
  const address = email(who);
  const result = await submitPublicApplication(
    slug,
    classCode,
    {
      formVersionId: form.form!.id,
      name: `Học viên ${who}`,
      email: address,
      phoneE164: phone(),
      acceptTerms: true,
    },
    { ip, requestId: ids.requestId },
  );
  const application = await owner.application.findFirst({
    where: { workspaceId: t.workspaceId, emailNormalized: address },
    orderBy: { submittedAt: "desc" },
  });
  return { result, application, address };
}

async function submitAndVerify(classCode: string, who: string) {
  const { application, address } = await submit(classCode, who);
  const mail = await mailFor(
    "m02.application.verification_requested",
    application!.id,
  );
  expect(mail?.to).toBe(address);
  const verified = await verifyApplication(tokenOf(mail), ids.requestId);
  return { ...verified, applicationId: application!.id, address };
}

async function studentFromInvitation(
  invitationId: string,
  address: string,
  event = "m02.invitation.issued",
) {
  const mail = await mailFor(event, invitationId);
  const token = tokenOf(mail);
  const opened = await openInvitationLink(token, ids.requestId);
  expect(opened.next).toBe("CREATE_ACCOUNT");
  const { userId } = await activateStudentFromInvitation({
    token,
    name: "Học viên Thử",
    phoneE164: phone(),
    passwordHash: "integration-test-not-a-real-hash",
    locale: "vi",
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

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  slug = `it-adm-${suffix}`;
  t = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: "Giáo viên tuyển sinh",
      email: email("teacher"),
      phoneE164: phone(),
      workspaceName: `Lớp tuyển sinh ${suffix}`,
      workspaceSlug: slug,
    },
  );
});

afterAll(async () => {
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

describe("M02 admissions", () => {
  it("runs submit → verify → approve → activate → accept end to end", async () => {
    const classroom = await openClass(1);
    const page = await getPublicClass(slug, classroom.code, ids.requestId);
    expect(page.acceptingApplications).toBe(true);
    expect(page.seats).toEqual({ display: "EXACT", available: 1 });

    const verified = await submitAndVerify(classroom.code, "s1");
    expect(verified.status).toBe("PENDING");
    expect(verified.code).toMatch(/^DK\d{3,}$/);

    const list = await listApplications(actor(), { classId: classroom.id });
    expect(list.items.map((item) => item.id)).toEqual([verified.applicationId]);

    const issued = await approveApplication(
      actor(),
      verified.applicationId,
      {},
    );
    expect(issued.code).toMatch(/^LM\d{3,}$/);
    const student = await studentFromInvitation(
      issued.invitationId,
      verified.address,
    );

    const accepted = await acceptInvitation(
      student,
      issued.invitationId,
      consent,
    );
    expect(accepted.studentCode).toMatch(/^HV\d{3,}$/);
    // Idempotent: nhận lại trả cùng membership.
    const again = await acceptInvitation(student, issued.invitationId, consent);
    expect(again.membershipId).toBe(accepted.membershipId);

    const application = await owner.application.findUniqueOrThrow({
      where: { id: verified.applicationId },
    });
    expect(application.status).toBe("ENROLLED");
    const receivable = await owner.receivable.findFirstOrThrow({
      where: { membershipId: accepted.membershipId },
    });
    expect(receivable.originalFee).toBe(1_500_000n);
    const hold = await owner.seatHold.findFirstOrThrow({
      where: { invitationId: issued.invitationId },
    });
    expect(hold.status).toBe("CONSUMED");

    const mine = await listMyClasses(student);
    expect(mine.map((row) => row.classCode)).toEqual([classroom.code]);
  });

  it("waitlists when full, links access by email and lets the guest withdraw", async () => {
    const classroom = await openClass(1);
    const first = await submitAndVerify(classroom.code, "w1");
    await approveApplication(actor(), first.applicationId, {});
    const second = await submitAndVerify(classroom.code, "w2");
    expect(second.status).toBe("WAITLISTED");

    await requestApplicationAccessLink(
      { slug, email: second.address, code: second.code, locale: "vi" },
      { ip, requestId: ids.requestId },
    );
    const mail = await mailFor(
      "m02.application.access_requested",
      second.applicationId,
    );
    const token = tokenOf(mail);
    const session = await openApplicationAccess(token, ids.requestId);
    // Liên kết dùng một lần.
    await expect(openApplicationAccess(token, ids.requestId)).rejects.toThrow();

    const parsed = readApplicantSession(session.value)!;
    expect(parsed.applicationId).toBe(second.applicationId);
    const tampered = session.value.replace(/.$/, (c) =>
      c === "A" ? "B" : "A",
    );
    expect(readApplicantSession(tampered)).toBeNull();

    const view = await getCurrentApplication(parsed, ids.requestId);
    expect(view.status).toBe("WAITLISTED");
    expect(view.waitlistPosition).toBe(1);
    expect(view).not.toHaveProperty("privateNote");

    const withdrawn = await withdrawCurrentApplication(parsed, ids.requestId);
    expect(withdrawn.status).toBe("WITHDRAWN");
    const entry = await owner.waitlistEntry.findFirstOrThrow({
      where: { applicationId: second.applicationId },
    });
    expect(entry.status).toBe("WITHDRAWN");
  });

  it("answers neutrally for honeypots and duplicate open applications", async () => {
    const classroom = await openClass(3);
    const before = await owner.application.count({
      where: { workspaceId: t.workspaceId },
    });
    const bot = await submitPublicApplication(
      slug,
      classroom.code,
      { website: "spam", email: email("bot") },
      { ip, requestId: ids.requestId },
    );
    expect(bot).toEqual({ status: "CHECK_EMAIL" });
    expect(
      await owner.application.count({ where: { workspaceId: t.workspaceId } }),
    ).toBe(before);

    const verified = await submitAndVerify(classroom.code, "dup");
    const form = await getPublicClass(slug, classroom.code, ids.requestId);
    const again = await submitPublicApplication(
      slug,
      classroom.code,
      {
        formVersionId: form.form!.id,
        name: "Học viên dup",
        email: verified.address,
        phoneE164: phone(),
        acceptTerms: true,
      },
      { ip, requestId: ids.requestId },
    );
    expect(again).toEqual({ status: "CHECK_EMAIL" });
    expect(
      await owner.application.count({
        where: {
          workspaceId: t.workspaceId,
          emailNormalized: verified.address,
        },
      }),
    ).toBe(1);
    // Thay vì đơn mới, người nộp nhận liên kết xem đơn hiện có.
    expect(
      await mailFor("m02.application.access_requested", verified.applicationId),
    ).not.toBeNull();
  });

  it("gives the last seat to exactly one of two concurrent invitations", async () => {
    const classroom = await openClass(1);
    const results = await Promise.allSettled([
      issueClassInvitations(actor(), classroom.id, {
        recipients: [{ email: email("race1") }],
      }),
      issueClassInvitations(actor(), classroom.id, {
        recipients: [{ email: email("race2") }],
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason.code).toBe("CLASS_FULL");
  });

  it("reports per-row outcomes for a batch that overflows the class", async () => {
    const classroom = await openClass(2);
    const { results } = await issueClassInvitations(actor(), classroom.id, {
      recipients: [
        { email: email("b1") },
        { email: email("b2") },
        { email: email("b3") },
      ],
    });
    expect(results.map((row) => row.outcome)).toEqual([
      "ISSUED",
      "ISSUED",
      "CLASS_FULL",
    ]);
  });

  it("frees the seat on revoke, decline and expiry", async () => {
    const classroom = await openClass(1);
    const issue = async (who: string) => {
      const { results } = await issueClassInvitations(actor(), classroom.id, {
        recipients: [{ email: email(who) }],
      });
      return owner.invitation.findFirstOrThrow({
        where: { workspaceId: t.workspaceId, code: results[0].code },
      });
    };

    const revoked = await issue("r1");
    await revokeInvitation(actor(), revoked.id, { reason: "Nhầm lớp" });

    // Sai email → phát hành lại: lời mời cũ REVOKED, lời mời mới giữ chỗ.
    const wrong = await issue("r2-sai");
    const reissued = await reissueInvitation(actor(), wrong.id, {
      email: email("r2"),
      reason: "Sai email",
    });
    const replacement = await owner.invitation.findUniqueOrThrow({
      where: { id: reissued.invitationId },
    });
    expect(replacement.replacesId).toBe(wrong.id);

    const student = await studentFromInvitation(
      replacement.id,
      email("r2"),
      "m02.invitation.reissued",
    );
    await declineInvitation(student, replacement.id, {});
    expect(
      (
        await owner.seatHold.findFirstOrThrow({
          where: { invitationId: replacement.id },
        })
      ).status,
    ).toBe("RELEASED");

    const late = await issue("late");
    // Giả lập thời gian trôi: hạn là cột bất biến nên tắt trigger trong
    // transaction của owner (chỉ trong test).
    const past = new Date(Date.now() - 1000);
    await owner.$transaction([
      owner.$executeRaw`SET LOCAL session_replication_role = replica`,
      owner.invitation.update({
        where: { id: late.id },
        data: { issuedAt: new Date(past.getTime() - 60_000), expiresAt: past },
      }),
      owner.seatHold.updateMany({
        where: { invitationId: late.id },
        data: { expiresAt: past },
      }),
    ]);
    const sweep = await runM02AdmissionSweep();
    expect(sweep.expired).toBeGreaterThanOrEqual(1);
    expect(
      (await owner.invitation.findUniqueOrThrow({ where: { id: late.id } }))
        .status,
    ).toBe("EXPIRED");

    // Chỗ đã trống: mời được người mới.
    await expect(issue("after")).resolves.toBeTruthy();
  });
});
