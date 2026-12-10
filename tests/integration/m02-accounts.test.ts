import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  approveApplication,
  completeStudentFirstLogin,
  getPublicClass,
  listClassCredentials,
  M02_SECRET,
  m02EmailForOutbox,
  provisionStudentsToClass,
  provisionTeacher,
  rateKeys,
  reissueStudentCredential,
  studentCredentialSecret,
  submitPublicApplication,
  updateAdmissionSettings,
  verifyApplication,
  m02TokenLink,
  M02_LINK,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";

/*
 * Giáo viên cấp tài khoản học viên (ADR 0009, Q17/Q18) chạy thật trên
 * PostgreSQL + RLS: tạo tài khoản với mật khẩu tạm và vào lớp ngay, email
 * không chứa mật khẩu trong outbox, xem lại/cấp lại, đăng nhập lần đầu xóa
 * bản mã hóa, duyệt đơn là vào lớp. Dữ liệu tự dọn theo `suffix`.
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
/** Mật khẩu tạm + hash giả: service không băm, adapter mới băm. */
const credential = (n: number) => ({
  password: `Tmpw-${2345 + n}-abcd`,
  hash: `integration-hash-${suffix}-${n}`,
});

let t: { userId: string; workspaceId: string };
let teacherEmail: string;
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

async function outboxFor(type: string, id: string) {
  const [event] = await owner.$queryRaw<
    { id: string; type: string; payload: unknown }[]
  >`SELECT id, type, payload FROM "OutboxEvent"
    WHERE type = ${type} AND payload::text LIKE ${"%" + id + "%"}
    ORDER BY "occurredAt" DESC LIMIT 1`;
  return event ?? null;
}

async function isMember(classId: string, userId: string) {
  const row = await owner.membership.findFirst({
    where: { classId, student: { userId } },
  });
  return Boolean(row);
}

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  slug = `it-acc-${suffix}`;
  teacherEmail = email("teacher");
  t = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: "Giáo viên cấp tài khoản",
      email: teacherEmail,
      phoneE164: phone(),
      workspaceName: `Lớp cấp tài khoản ${suffix}`,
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

describe("M02 student accounts (ADR 0009)", () => {
  it("creates accounts with temporary passwords and enrols them at once", async () => {
    const classroom = await openClass(10);
    const an = email("an");
    const binh = email("binh");
    const { results } = await provisionStudentsToClass(
      actor(),
      classroom.id,
      {
        recipients: [
          { email: an, name: "Nguyễn Văn An" },
          { email: binh },
          { email: teacherEmail },
        ],
        sendEmail: true,
      },
      [credential(1), credential(2), credential(3)],
    );
    expect(results.map((row) => row.outcome)).toEqual([
      "CREATED",
      "CREATED",
      "ROLE_NOT_ELIGIBLE",
    ]);
    expect(results[0]!.password).toBe(credential(1).password);
    expect(results[1]!.name).toBe(binh.split("@")[0]);

    const user = await owner.user.findUniqueOrThrow({
      where: { email: an },
      include: { accounts: true },
    });
    expect(user.role).toBe("STUDENT");
    expect(user.mustChangePassword).toBe(true);
    expect(user.emailVerified).toBe(true);
    expect(user.accounts[0]!.password).toBe(credential(1).hash);
    expect(await isMember(classroom.id, user.id)).toBe(true);

    // Outbox chỉ có id bản ghi; job email giải mã lúc gửi.
    const issue = await owner.studentCredentialIssue.findFirstOrThrow({
      where: { userId: user.id },
    });
    expect(issue.passwordCipher).not.toBeNull();
    const event = await outboxFor("m02.student.credential_issued", issue.id);
    expect(JSON.stringify(event?.payload)).not.toContain(
      credential(1).password,
    );
    const mail = await m02EmailForOutbox(event!);
    expect(mail?.to).toBe(an);
    expect(mail?.text).toContain(M02_SECRET);
    expect(mail?.text).not.toContain(credential(1).password);
    expect(mail?.secretRef).toEqual({
      workspaceId: t.workspaceId,
      issueId: issue.id,
    });
    expect(
      await studentCredentialSecret(t.workspaceId, issue.id, ids.requestId),
    ).toBe(credential(1).password);

    // Học viên đã có tài khoản: vào lớp khác ngay, không cấp mật khẩu mới.
    const second = await openClass(10);
    const again = await provisionStudentsToClass(
      actor(),
      second.id,
      { recipients: [{ email: an }], sendEmail: false },
      [credential(4)],
    );
    expect(again.results[0]!.outcome).toBe("ADDED");
    expect(again.results[0]!.password).toBeUndefined();
    expect(await isMember(second.id, user.id)).toBe(true);
  });

  it("lists, reissues and consumes temporary passwords on first login", async () => {
    const classroom = await openClass(10);
    const chi = email("chi");
    await provisionStudentsToClass(
      actor(),
      classroom.id,
      { recipients: [{ email: chi, name: "Trần Chi" }], sendEmail: false },
      [credential(5)],
    );
    const user = await owner.user.findUniqueOrThrow({ where: { email: chi } });

    const listed = await listClassCredentials(actor(), classroom.id);
    expect(listed.rows).toHaveLength(1);
    expect(listed.rows[0]).toMatchObject({
      userId: user.id,
      state: "ACTIVE",
      password: credential(5).password,
      reissuable: true,
    });

    // Cấp lại: mật khẩu mới, phiên cũ bị xóa, bản cũ bị thu hồi.
    await owner.session.create({
      data: {
        id: `s-old-${suffix}`,
        token: `t-old-${suffix}`,
        userId: user.id,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    const reissued = await reissueStudentCredential(
      actor(),
      classroom.id,
      user.id,
      { sendEmail: false },
      credential(6),
    );
    expect(reissued.password).toBe(credential(6).password);
    expect(await owner.session.count({ where: { userId: user.id } })).toBe(0);
    const issues = await owner.studentCredentialIssue.findMany({
      where: { userId: user.id },
      orderBy: { issuedAt: "asc" },
    });
    expect(issues).toHaveLength(2);
    expect(issues[0]!.revokedAt).not.toBeNull();
    expect(issues[0]!.passwordCipher).toBeNull();

    // Đăng nhập lần đầu: giữ phiên hiện tại, xóa phiên khác và bản mã hóa.
    for (const name of ["current", "other"])
      await owner.session.create({
        data: {
          id: `s-${name}-${suffix}`,
          token: `t-${name}-${suffix}`,
          userId: user.id,
          expiresAt: new Date(Date.now() + 3_600_000),
        },
      });
    const student = {
      id: user.id,
      role: "STUDENT" as const,
      requestId: ids.requestId,
    };
    await completeStudentFirstLogin(student, {
      passwordHash: `own-hash-${suffix}`,
      name: "Trần Thị Chi",
      chineseName: "陈芝",
      phoneE164: phone(),
      locale: "zh-CN",
      timezone: "Asia/Ho_Chi_Minh",
      currentSessionId: `s-current-${suffix}`,
    });
    const after = await owner.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { accounts: true, profile: true, sessions: true },
    });
    expect(after.mustChangePassword).toBe(false);
    expect(after.name).toBe("Trần Thị Chi");
    expect(after.accounts[0]!.password).toBe(`own-hash-${suffix}`);
    expect(after.profile?.locale).toBe("zh-CN");
    expect(after.sessions.map((s) => s.id)).toEqual([`s-current-${suffix}`]);
    const live = await owner.studentCredentialIssue.findMany({
      where: { userId: user.id, passwordCipher: { not: null } },
    });
    expect(live).toHaveLength(0);

    const changed = await listClassCredentials(actor(), classroom.id);
    expect(changed.rows[0]).toMatchObject({
      state: "CHANGED",
      password: null,
      reissuable: false,
    });
    await expect(
      reissueStudentCredential(
        actor(),
        classroom.id,
        user.id,
        {},
        credential(7),
      ),
    ).rejects.toMatchObject({ code: "CREDENTIAL_NOT_REISSUABLE" });
    // Lần thứ hai bị từ chối: không còn mật khẩu tạm để đổi.
    await expect(
      completeStudentFirstLogin(student, {
        passwordHash: "x",
        name: "Trần Thị Chi",
        phoneE164: phone(),
        locale: "vi",
        timezone: "Asia/Ho_Chi_Minh",
        currentSessionId: `s-current-${suffix}`,
      }),
    ).rejects.toMatchObject({ code: "STATE_CHANGED" });
  });

  it("enrols a public applicant as soon as the teacher approves", async () => {
    const classroom = await openClass(5);
    const form = await getPublicClass(slug, classroom.code, ids.requestId);
    const address = email("dung");
    await submitPublicApplication(
      slug,
      classroom.code,
      {
        formVersionId: form.form!.id,
        name: "Lê Dũng",
        email: address,
        phoneE164: phone(),
        acceptTerms: true,
      },
      { ip, requestId: ids.requestId },
    );
    const application = await owner.application.findFirstOrThrow({
      where: { workspaceId: t.workspaceId, emailNormalized: address },
    });
    const event = await outboxFor(
      "m02.application.verification_requested",
      application.id,
    );
    const mail = await m02EmailForOutbox(event!);
    const href = m02TokenLink(
      event!.type,
      mail!.tokenRef!.subjectId,
      mail!.tokenRef!.version,
    );
    const token = decodeURIComponent(
      mail!.text.replace(M02_LINK, href ?? "").match(/token=([^\s]+)/)![1]!,
    );
    await verifyApplication(token, ids.requestId);

    const approved = await approveApplication(actor(), application.id, {}, [
      credential(8),
    ]);
    expect(approved.outcome).toBe("CREATED");
    expect(approved.password).toBe(credential(8).password);
    const user = await owner.user.findUniqueOrThrow({
      where: { email: address },
    });
    expect(user.name).toBe("Lê Dũng");
    expect(await isMember(classroom.id, user.id)).toBe(true);
    const after = await owner.application.findUniqueOrThrow({
      where: { id: application.id },
    });
    expect(after.status).toBe("ENROLLED");
  });
});
