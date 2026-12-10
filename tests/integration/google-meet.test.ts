import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { actorTransaction, db } from "@qllh/database";
import { GOOGLE_MEET_SCOPE } from "@qllh/domain";
import {
  applyClassLinkToLessons,
  completeGoogleConnect,
  configureGoogleEndpointsForTest,
  createClassMeetLink,
  createLessonMeetLink,
  disconnectGoogle,
  getGoogleIntegrationStatus,
  getIntegrationAdminOverview,
  integrationNotificationsForOutbox,
  INTEGRATION_EVENTS,
  joinLesson,
  m03NotificationsForOutbox,
  M03_EVENTS,
  memberCalendar,
  provisionTeacher,
  resetGoogleTokenCacheForTest,
  startGoogleConnect,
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

/*
 * Tích hợp Google Meet giai đoạn 1 (GM-T01–T12, thiết kế mục 12). Google
 * được thay bằng server HTTP giả trong tiến trình; không gọi Google thật,
 * không dùng dữ liệu thật.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const phone = () =>
  `+849${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`;
const MIN = 60_000;
const DAY = 86_400_000;
const CLIENT_ID = `it-client-${suffix}.apps.example.invalid`;
const MANUAL = "https://meet.example.invalid/manual-room";

type Teacher = { userId: string; workspaceId: string };
let a: Teacher;
let b: Teacher;
let adminId: string;
const teacher = (t: Teacher) => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const student = (user: { id: string; email: string }) => ({
  id: user.id,
  role: "STUDENT" as const,
  email: user.email,
  requestId: ids.requestId,
});

// ---------------------------------------------------------------------------
// Server Google giả
// ---------------------------------------------------------------------------

type Fake = {
  refresh: "ok" | "invalid_grant";
  revokeStatus: number;
  meet: "ok" | 403 | 429 | 500;
  /** Chạy trước khi trả phòng (mô phỏng buổi bị sửa trong lúc gọi Google). */
  beforeSpace: (() => Promise<void>) | null;
  spaces: number;
  revoked: string[];
  /** Mọi token/code đã cấp, để quét rò rỉ (GM-T11). */
  secrets: string[];
  meetingUris: string[];
};
const fake: Fake = {
  refresh: "ok",
  revokeStatus: 200,
  meet: "ok",
  beforeSpace: null,
  spaces: 0,
  revoked: [],
  secrets: [],
  meetingUris: [],
};
let server: Server;

const b64 = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

async function readForm(request: import("node:http").IncomingMessage) {
  let body = "";
  for await (const chunk of request) body += chunk;
  return new URLSearchParams(body);
}

function token() {
  const value = `tok-${randomUUID()}`;
  fake.secrets.push(value);
  return value;
}

async function handle(
  request: import("node:http").IncomingMessage,
  response: import("node:http").ServerResponse,
) {
  const send = (status: number, json: unknown) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(json));
  };
  const url = new URL(request.url ?? "/", "http://fake");
  if (url.pathname === "/token") {
    const form = await readForm(request);
    if (form.get("grant_type") === "authorization_code") {
      // code = "c|sub|email|meet?" (mã giả do test tự đặt).
      const [, sub, email, meet] = (form.get("code") ?? "").split("|");
      if (!sub || !form.get("code_verifier"))
        return send(400, { error: "invalid_grant" });
      return send(200, {
        access_token: token(),
        refresh_token: token(),
        expires_in: 3599,
        scope: [
          "openid",
          "https://www.googleapis.com/auth/userinfo.email",
          ...(meet === "no" ? [] : [GOOGLE_MEET_SCOPE]),
        ].join(" "),
        id_token: `${b64({ alg: "none" })}.${b64({
          iss: "https://accounts.google.com",
          aud: CLIENT_ID,
          sub,
          email,
        })}.sig`,
      });
    }
    if (fake.refresh === "invalid_grant")
      return send(400, { error: "invalid_grant" });
    return send(200, { access_token: token(), expires_in: 3599 });
  }
  if (url.pathname === "/revoke") {
    const form = await readForm(request);
    fake.revoked.push(form.get("token") ?? "");
    return send(fake.revokeStatus, {});
  }
  if (url.pathname === "/v2/spaces" && request.method === "POST") {
    if (fake.meet === 403)
      return send(403, { error: { status: "PERMISSION_DENIED" } });
    if (fake.meet === 429) return send(429, {});
    if (fake.meet === 500) return send(500, {});
    fake.spaces++;
    await fake.beforeSpace?.();
    const id = `it${suffix}${fake.spaces}`.replace(/[^A-Za-z0-9]/g, "");
    const meetingUri = `https://meet.google.com/${id}`;
    fake.meetingUris.push(meetingUri);
    return send(200, { name: `spaces/${id}`, meetingUri });
  }
  send(404, {});
}

// ---------------------------------------------------------------------------

async function provision(name: string) {
  return provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: ids.email(name),
      phoneE164: phone(),
      workspaceName: `GM ${name} ${suffix}`,
      workspaceSlug: `it-${name}-${suffix}`,
    },
  );
}

async function setSetting(key: string, value: unknown) {
  const updated = await owner.systemSettingOverride.updateMany({
    where: { key, scope: "SYSTEM", scopeId: null },
    data: { value: value as never },
  });
  if (updated.count === 0)
    await owner.systemSettingOverride.create({
      data: {
        key,
        scope: "SYSTEM",
        value: value as never,
        reason: "Kiểm thử Google Meet",
        createdById: adminId,
      },
    });
}

async function connect(
  t: Teacher,
  input: { sub: string; email: string; meet?: "no" },
) {
  const { authorizeUrl } = await startGoogleConnect(teacher(t), {});
  const state = new URL(authorizeUrl).searchParams.get("state")!;
  return completeGoogleConnect(teacher(t), {
    state,
    code: `c|${input.sub}|${input.email}|${input.meet ?? "yes"}`,
  });
}

async function outbox(type: string, needle: string) {
  return owner.$queryRaw<
    Array<{ id: string; type: string; payload: Record<string, unknown> }>
  >`SELECT id, type, payload FROM "OutboxEvent"
    WHERE type = ${type} AND payload::text LIKE ${"%" + needle + "%"}
    ORDER BY "occurredAt" ASC`;
}

const originalEnv = {
  id: process.env.GOOGLE_INTEGRATION_CLIENT_ID,
  secret: process.env.GOOGLE_INTEGRATION_CLIENT_SECRET,
  redirect: process.env.GOOGLE_INTEGRATION_REDIRECT_URI,
};

beforeAll(async () => {
  server = createServer((request, response) => {
    void handle(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  configureGoogleEndpointsForTest({
    authorize: `${base}/auth`,
    token: `${base}/token`,
    revoke: `${base}/revoke`,
    meet: base,
  });
  process.env.GOOGLE_INTEGRATION_CLIENT_ID = CLIENT_ID;
  process.env.GOOGLE_INTEGRATION_CLIENT_SECRET = `secret-${suffix}`;
  process.env.GOOGLE_INTEGRATION_REDIRECT_URI =
    "http://localhost:3000/api/integrations/google/callback";
  adminId = await fixtureAdmin(suffix);
  a = await provision("gma");
  b = await provision("gmb");
  await setSetting("integrations.google_meet_enabled", true);
  await setSetting("integrations.meet_create_per_hour", 200);
});

beforeEach(() => {
  fake.refresh = "ok";
  fake.revokeStatus = 200;
  fake.meet = "ok";
  fake.beforeSpace = null;
  resetGoogleTokenCacheForTest();
});

afterAll(async () => {
  configureGoogleEndpointsForTest(null);
  process.env.GOOGLE_INTEGRATION_CLIENT_ID = originalEnv.id;
  process.env.GOOGLE_INTEGRATION_CLIENT_SECRET = originalEnv.secret;
  process.env.GOOGLE_INTEGRATION_REDIRECT_URI = originalEnv.redirect;
  await owner.systemSettingOverride.deleteMany({
    where: {
      key: {
        in: [
          "integrations.google_meet_enabled",
          "integrations.meet_create_per_hour",
        ],
      },
      scope: "SYSTEM",
    },
  });
  const workspaces = [a?.workspaceId, b?.workspaceId].filter(Boolean);
  if (workspaces.length)
    await owner.$executeRaw`DELETE FROM "OutboxEvent"
      WHERE payload->>'workspaceId' = ANY(${workspaces})`;
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
  await new Promise((resolve) => server.close(resolve));
});

// ---------------------------------------------------------------------------

describe("connect (SQ-GM-01)", () => {
  it("GM-T01: stores the chosen Google account, independent of the login email", async () => {
    const result = await connect(a, {
      sub: `sub-a-${suffix}`,
      email: `Other.Account-${suffix}@example.invalid`,
    });
    expect(result).toMatchObject({ error: null, popup: false });
    expect(result.returnTo).toBe("/giaovien/workspace?tab=integrations");
    const status = await getGoogleIntegrationStatus(teacher(a));
    expect(status).toMatchObject({
      available: true,
      connected: true,
      status: "ACTIVE",
      email: `other.account-${suffix}@example.invalid`,
      differsFromLogin: true,
    });
    expect(JSON.stringify(status)).not.toMatch(/tok-/);
    const row = await owner.workspaceIntegration.findFirstOrThrow({
      where: { workspaceId: a.workspaceId },
    });
    expect(row.refreshTokenCipher).not.toBeNull();
    // Chỉ lưu bản mã hóa: không token nào nằm nguyên văn trong cipher.
    for (const secret of fake.secrets)
      expect(
        Buffer.from(row.refreshTokenCipher!).toString("utf8"),
      ).not.toContain(secret);
    // Đăng nhập của giáo viên không đổi.
    const user = await owner.user.findUniqueOrThrow({
      where: { id: a.userId },
    });
    expect(user.email).toBe(ids.email("gma"));
  });

  it("GM-T01: reconnecting the same account keeps the grant; a new account revokes the old token", async () => {
    const before = fake.revoked.length;
    await connect(a, {
      sub: `sub-a-${suffix}`,
      email: `other.account-${suffix}@example.invalid`,
    });
    expect(fake.revoked.length).toBe(before);
    const old = await owner.workspaceIntegration.findFirstOrThrow({
      where: { workspaceId: a.workspaceId },
    });
    await connect(a, {
      sub: `sub-a2-${suffix}`,
      email: `second-${suffix}@example.invalid`,
    });
    expect(fake.revoked.length).toBe(before + 1);
    const now = await owner.workspaceIntegration.findFirstOrThrow({
      where: { workspaceId: a.workspaceId },
    });
    expect(now.connectionVersion).toBe(old.connectionVersion + 1);
    expect(now.externalEmail).toBe(`second-${suffix}@example.invalid`);
    const audit = await owner.auditEvent.findFirst({
      where: {
        workspaceId: a.workspaceId,
        action: INTEGRATION_EVENTS.accountChanged,
      },
    });
    expect(audit).not.toBeNull();
  });

  it("GM-T02: rejects reused, foreign, unsafe and expired state", async () => {
    const { authorizeUrl } = await startGoogleConnect(teacher(b), {});
    const url = new URL(authorizeUrl);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("scope")).toContain(GOOGLE_MEET_SCOPE);
    const state = url.searchParams.get("state")!;
    // State của B không dùng được bởi A (RLS + userId).
    await expect(
      completeGoogleConnect(teacher(a), {
        state,
        code: "c|x|x@example.invalid",
      }),
    ).rejects.toMatchObject({ code: "GOOGLE_STATE_INVALID" });
    const first = await completeGoogleConnect(teacher(b), {
      state,
      error: "access_denied",
    });
    expect(first.error).toBe("GOOGLE_CONNECT_CANCELLED");
    // Dùng lại state đã tiêu thụ.
    await expect(
      completeGoogleConnect(teacher(b), {
        state,
        code: `c|sub-b|b-${suffix}@example.invalid`,
      }),
    ).rejects.toMatchObject({ code: "GOOGLE_STATE_INVALID" });
    // returnTo ra ngoài cổng giáo viên.
    for (const returnTo of [
      "https://evil.example.invalid/",
      "//evil.example.invalid",
      "/hocvien",
      "/giaovien\\..\\x",
    ])
      await expect(
        startGoogleConnect(teacher(b), { returnTo }),
      ).rejects.toMatchObject({ name: "ZodError" });
    // Hết hạn.
    const second = await startGoogleConnect(teacher(b), {});
    const expired = new URL(second.authorizeUrl).searchParams.get("state")!;
    await owner.$executeRaw`UPDATE "OAuthConnectState"
      SET "createdAt" = now() - interval '20 minutes', "expiresAt" = now() - interval '11 minutes'
      WHERE id = ${expired}`;
    await expect(
      completeGoogleConnect(teacher(b), {
        state: expired,
        code: `c|sub-b|b-${suffix}@example.invalid`,
      }),
    ).rejects.toMatchObject({ code: "GOOGLE_STATE_INVALID" });
    expect(
      await owner.workspaceIntegration.count({
        where: { workspaceId: b.workspaceId },
      }),
    ).toBe(0);
  });

  it("GM-T03: a consent without the Meet scope is not stored and is revoked", async () => {
    const before = fake.revoked.length;
    const result = await connect(b, {
      sub: `sub-b-${suffix}`,
      email: `b-${suffix}@example.invalid`,
      meet: "no",
    });
    expect(result.error).toBe("GOOGLE_SCOPE_MISSING");
    expect(fake.revoked.length).toBe(before + 1);
    expect(
      await owner.workspaceIntegration.count({
        where: { workspaceId: b.workspaceId },
      }),
    ).toBe(0);
  });
});

describe("lesson and class links (SQ-GM-02, 6.3)", () => {
  it("GM-T04: creates a lesson room, keeps the link private and lets students join", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 5 * MIN),
    });
    const me = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: `gm${seq++}`,
      code: `HV${tag()}`,
    });
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: me.student.id,
      joinedAt: new Date(Date.now() - DAY),
    });

    const created = await createLessonMeetLink(
      teacher(a),
      lesson.id,
      { version: lesson.version },
      { idempotencyKey: `gm-t04-${suffix}` },
    );
    const uri = fake.meetingUris.at(-1)!;
    expect(created.lesson).toMatchObject({
      meetingUrl: uri,
      meetingProvider: "GOOGLE_MEET",
      modeOverridden: true,
      version: lesson.version + 1,
    });
    expect(created.lesson).not.toHaveProperty("meetSpaceName");
    expect(created.lesson).not.toHaveProperty("meetingUrlCipher");
    const row = await owner.lesson.findUniqueOrThrow({
      where: { id: lesson.id },
    });
    expect(row.meetSpaceName).toMatch(/^spaces\//);
    expect(row.meetOwnerEmail).toBe(`second-${suffix}@example.invalid`);

    const calendar = await memberCalendar(student(me.user), {
      from: new Date(Date.now() - DAY).toISOString(),
      to: new Date(Date.now() + DAY).toISOString(),
    });
    const text = JSON.stringify(calendar);
    expect(text).not.toContain(uri);
    expect(text).not.toContain("spaces/");
    expect(await joinLesson(student(me.user), lesson.id)).toEqual({
      outcome: "ALLOWED",
      url: uri,
    });

    // Đã có link → cần xác nhận thay.
    await expect(
      createLessonMeetLink(teacher(a), lesson.id, { version: row.version }),
    ).rejects.toMatchObject({ code: "MEETING_LINK_EXISTS" });
    // Buổi trực tiếp không tạo được.
    const room = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + DAY),
      mode: "IN_PERSON",
    });
    await expect(
      createLessonMeetLink(teacher(a), room.id, { version: room.version }),
    ).rejects.toMatchObject({ code: "LESSON_NOT_ONLINE" });
  });

  it("GM-T05: the same Idempotency-Key creates one room and returns one result", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 2 * DAY),
      status: "DRAFT",
    });
    const before = fake.spaces;
    const key = `gm-t05-${suffix}`;
    const [one, two] = await Promise.all([
      createLessonMeetLink(
        teacher(a),
        lesson.id,
        { version: 0 },
        { idempotencyKey: key },
      ),
      createLessonMeetLink(
        teacher(a),
        lesson.id,
        { version: 0 },
        { idempotencyKey: key },
      ),
    ]);
    expect(fake.spaces).toBe(before + 1);
    expect(two).toEqual(one);
    const again = await createLessonMeetLink(
      teacher(a),
      lesson.id,
      { version: 0 },
      { idempotencyKey: key },
    );
    expect(again).toEqual(one);
    expect(fake.spaces).toBe(before + 1);
    // Cùng key, nội dung khác → xung đột.
    await expect(
      createLessonMeetLink(
        teacher(a),
        lesson.id,
        { version: 0, replace: true },
        { idempotencyKey: key },
      ),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });

  it("GM-T06: a lesson edited while Google answers stays unchanged (orphan room logged)", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      meetingUrl: MANUAL,
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 2 * DAY),
      meetingUrl: MANUAL,
    });
    fake.beforeSpace = async () => {
      await owner.lesson.update({
        where: { id: lesson.id },
        data: { title: "Đã sửa", version: { increment: 1 } },
      });
    };
    await expect(
      createLessonMeetLink(teacher(a), lesson.id, {
        version: lesson.version,
        replace: true,
      }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
    const row = await owner.lesson.findUniqueOrThrow({
      where: { id: lesson.id },
    });
    expect(row.meetingProvider).toBe("MANUAL");
    expect(
      Buffer.compare(row.meetingUrlCipher!, lesson.meetingUrlCipher!),
    ).toBe(0);
    const orphan = await owner.auditEvent.findFirst({
      where: {
        workspaceId: a.workspaceId,
        action: INTEGRATION_EVENTS.meetSpaceOrphaned,
        targetId: lesson.id,
      },
    });
    expect(orphan).not.toBeNull();
  });

  it("GM-T07: replacing a published link notifies students without the link; revision keeps only flags", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      meetingUrl: MANUAL,
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 3 * DAY),
      meetingUrl: MANUAL,
    });
    const me = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: `gm${seq++}`,
      code: `HV${tag()}`,
    });
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: me.student.id,
      joinedAt: new Date(Date.now() - DAY),
    });
    const result = await createLessonMeetLink(teacher(a), lesson.id, {
      version: lesson.version,
      replace: true,
    });
    expect(result).toMatchObject({ replaced: true, notified: true });
    const [event] = await outbox(M03_EVENTS.lessonUpdated, lesson.id);
    expect(event).toBeDefined();
    expect(JSON.stringify(event!.payload)).not.toContain("meet.google.com");
    expect(await m03NotificationsForOutbox(event!)).toBe(1);
    const note = await owner.notification.findFirstOrThrow({
      where: { outboxEventId: event!.id },
    });
    expect(note).toMatchObject({
      userId: me.user.id,
      kind: "lesson_link_updated",
    });
    expect(JSON.stringify(note)).not.toContain("meet.google.com");
    const revision = await owner.lessonRevision.findFirstOrThrow({
      where: { lessonId: lesson.id },
      orderBy: { createdAt: "desc" },
    });
    const revisionText = JSON.stringify(revision);
    expect(revisionText).not.toContain("meet.google.com");
    expect(revisionText).not.toContain("spaces/");
    expect(revisionText).toContain("linkChanged");
  });

  it("creates the class default room and applies it to future inherited lessons only", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      meetingUrl: MANUAL,
    });
    const inherit = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 4 * DAY),
      meetingUrl: MANUAL,
    });
    const own = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 5 * DAY),
      meetingUrl: MANUAL,
    });
    await owner.lesson.update({
      where: { id: own.id },
      data: { modeOverridden: true },
    });
    const result = await createClassMeetLink(
      teacher(a),
      klass.id,
      { version: klass.version, replace: true },
      { idempotencyKey: `gm-class-${suffix}` },
    );
    expect(result).toMatchObject({ replaced: true, futureLessons: 1 });
    expect(result.class).toMatchObject({ meetingProvider: "GOOGLE_MEET" });
    expect(result.class).not.toHaveProperty("meetSpaceName");
    const uri = fake.meetingUris.at(-1)!;
    expect(result.class.meetingUrl).toBe(uri);

    expect(
      await applyClassLinkToLessons(teacher(a), klass.id, {
        classVersion: result.class.version,
        dryRun: true,
      }),
    ).toEqual({ dryRun: true, count: 1 });
    expect(
      await applyClassLinkToLessons(teacher(a), klass.id, {
        classVersion: result.class.version,
      }),
    ).toEqual({ dryRun: false, count: 1 });
    const [after, kept] = await Promise.all([
      owner.lesson.findUniqueOrThrow({ where: { id: inherit.id } }),
      owner.lesson.findUniqueOrThrow({ where: { id: own.id } }),
    ]);
    expect(after).toMatchObject({
      meetingProvider: "GOOGLE_MEET",
      modeOverridden: false,
    });
    expect(kept.meetingProvider).toBe("MANUAL");
    await expect(
      applyClassLinkToLessons(teacher(a), klass.id, {
        classVersion: result.class.version - 1,
      }),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
  });
});

describe("token lifecycle (6.4, 6.5)", () => {
  it("GM-T08: invalid_grant marks the connection for reconnect and notifies once", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 2 * DAY),
      status: "DRAFT",
    });
    fake.refresh = "invalid_grant";
    await expect(
      createLessonMeetLink(teacher(a), lesson.id, { version: 0 }),
    ).rejects.toMatchObject({ code: "GOOGLE_RECONNECT_REQUIRED" });
    const row = await owner.workspaceIntegration.findFirstOrThrow({
      where: { workspaceId: a.workspaceId },
    });
    expect(row).toMatchObject({
      status: "NEEDS_RECONNECT",
      refreshTokenCipher: null,
      refreshTokenKeyVer: null,
    });
    // Lần sau báo ngay, không gọi Google.
    await expect(
      createLessonMeetLink(teacher(a), lesson.id, { version: 0 }),
    ).rejects.toMatchObject({ code: "GOOGLE_RECONNECT_REQUIRED" });
    const events = await outbox(INTEGRATION_EVENTS.needsReconnect, row.id);
    expect(events).toHaveLength(1);
    for (const event of events) await integrationNotificationsForOutbox(event);
    await integrationNotificationsForOutbox(events[0]!);
    const notes = await owner.notification.findMany({
      where: { userId: a.userId, kind: "google_reconnect_required" },
    });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      targetType: "WorkspaceIntegration",
      targetId: a.workspaceId,
    });
    const status = await getGoogleIntegrationStatus(teacher(a));
    expect(status).toMatchObject({
      connected: false,
      status: "NEEDS_RECONNECT",
    });

    // Kết nối lại cùng tài khoản → ACTIVE.
    fake.refresh = "ok";
    await connect(a, {
      sub: `sub-a2-${suffix}`,
      email: `second-${suffix}@example.invalid`,
    });
    expect((await getGoogleIntegrationStatus(teacher(a))).status).toBe(
      "ACTIVE",
    );
  });

  it("GM-T09: disconnect deletes locally even when Google revoke fails; old links still join", async () => {
    // Buổi sắp diễn ra của GM-T04 chiếm khung giờ này: hủy để không trùng lịch.
    await owner.lesson.updateMany({
      where: {
        workspaceId: a.workspaceId,
        startsAt: { lt: new Date(Date.now() + 3 * 60 * MIN) },
      },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelReason: "Kiểm thử",
      },
    });
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 5 * MIN),
    });
    await createLessonMeetLink(teacher(a), lesson.id, {
      version: lesson.version,
    });
    const uri = fake.meetingUris.at(-1)!;
    const me = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: `gm${seq++}`,
      code: `HV${tag()}`,
    });
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: me.student.id,
      joinedAt: new Date(Date.now() - DAY),
    });
    fake.revokeStatus = 503;
    const result = await disconnectGoogle(teacher(a));
    expect(result).toMatchObject({ connected: false, revokeFailed: true });
    expect(
      await owner.workspaceIntegration.count({
        where: { workspaceId: a.workspaceId },
      }),
    ).toBe(0);
    const audit = await owner.auditEvent.findFirstOrThrow({
      where: {
        workspaceId: a.workspaceId,
        action: INTEGRATION_EVENTS.disconnected,
      },
    });
    expect(JSON.stringify(audit.after)).toContain("revokeFailed");
    expect(await joinLesson(student(me.user), lesson.id)).toEqual({
      outcome: "ALLOWED",
      url: uri,
    });
    await expect(
      createLessonMeetLink(teacher(a), lesson.id, {
        version: lesson.version + 1,
        replace: true,
      }),
    ).rejects.toMatchObject({ code: "GOOGLE_NOT_CONNECTED" });
  });
});

describe("access and leakage (GM-T10–T12)", () => {
  it("GM-T10: other workspaces get 404, students are refused, locked workspaces are blocked", async () => {
    await connect(a, {
      sub: `sub-a3-${suffix}`,
      email: `third-${suffix}@example.invalid`,
    });
    await connect(b, {
      sub: `sub-b2-${suffix}`,
      email: `b2-${suffix}@example.invalid`,
    });
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 2 * DAY),
      status: "DRAFT",
    });
    const before = fake.spaces;
    await expect(
      createLessonMeetLink(teacher(b), lesson.id, { version: 0 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      createClassMeetLink(teacher(b), klass.id, { version: klass.version }),
    ).rejects.toMatchObject({ status: 404 });
    const me = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: `gm${seq++}`,
      code: `HV${tag()}`,
    });
    await expect(
      createLessonMeetLink(
        { id: me.user.id, role: "STUDENT" as never, requestId: ids.requestId },
        lesson.id,
        { version: 0 },
      ),
    ).rejects.toBeTruthy();
    expect(fake.spaces).toBe(before);

    await owner.workspace.update({
      where: { id: b.workspaceId },
      data: { status: "LOCKED" },
    });
    try {
      const klassB = await m03Class(owner, {
        workspaceId: b.workspaceId,
        teacherId: b.userId,
        tag: tag(),
      });
      await expect(
        createClassMeetLink(teacher(b), klassB.id, { version: klassB.version }),
      ).rejects.toMatchObject({ code: "WORKSPACE_LOCKED" });
      // Ngắt kết nối vẫn được khi bị khóa.
      await expect(disconnectGoogle(teacher(b))).resolves.toMatchObject({
        connected: false,
      });
    } finally {
      await owner.workspace.update({
        where: { id: b.workspaceId },
        data: { status: "ACTIVE" },
      });
    }
  });

  it("GM-T11: no token, code or meeting link in audit, outbox, revisions or notifications", async () => {
    const workspaces = [a.workspaceId, b.workspaceId];
    const [audits, events, revisions, notes] = await Promise.all([
      owner.auditEvent.findMany({ where: { workspaceId: { in: workspaces } } }),
      owner.$queryRaw<
        Array<{ payload: unknown }>
      >`SELECT payload FROM "OutboxEvent"
        WHERE payload->>'workspaceId' = ANY(${workspaces})`,
      owner.lessonRevision.findMany({
        where: { workspaceId: { in: workspaces } },
      }),
      owner.notification.findMany({
        where: { workspaceId: { in: workspaces } },
      }),
    ]);
    const text = JSON.stringify({ audits, events, revisions, notes });
    expect(text.length).toBeGreaterThan(100);
    for (const secret of fake.secrets) expect(text).not.toContain(secret);
    for (const uri of fake.meetingUris) expect(text).not.toContain(uri);
    expect(text).not.toContain("c|sub-");
    expect(text).not.toContain("spaces/");
    expect(text).not.toContain(`secret-${suffix}`);
  });

  it("GM-T12: student, member and admin contexts cannot read WorkspaceIntegration", async () => {
    expect(
      await owner.workspaceIntegration.count({
        where: { workspaceId: a.workspaceId },
      }),
    ).toBe(1);
    const me = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: `gm${seq++}`,
      code: `HV${tag()}`,
    });
    for (const actor of [
      { id: me.user.id, role: "STUDENT" as const },
      { id: me.user.id, role: "MEMBER" as never },
      { id: adminId, role: "ADMIN" as const },
    ]) {
      const [integrations, states] = await actorTransaction(
        { ...actor, requestId: ids.requestId },
        (tx) =>
          Promise.all([
            tx.workspaceIntegration.count(),
            tx.oAuthConnectState.count(),
          ]),
      );
      expect(integrations, actor.role).toBe(0);
      expect(states, actor.role).toBe(0);
    }
    // Admin chỉ thấy số đếm.
    const overview = await getIntegrationAdminOverview({
      id: adminId,
      role: "ADMIN",
      requestId: ids.requestId,
    });
    expect(overview.configured).toBe(true);
    expect(overview.active).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(overview)).not.toContain("@");
  });

  it("enforces the per-workspace hourly room limit and the admin switch", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 2 * DAY),
      status: "DRAFT",
    });
    await setSetting("integrations.meet_create_per_hour", 1);
    try {
      await expect(
        createLessonMeetLink(teacher(a), lesson.id, { version: 0 }),
      ).rejects.toMatchObject({ code: "GOOGLE_RATE_LIMITED", status: 429 });
    } finally {
      await setSetting("integrations.meet_create_per_hour", 200);
    }
    await setSetting("integrations.google_meet_enabled", false);
    try {
      expect(
        (await getGoogleIntegrationStatus(teacher(a))).unavailableReason,
      ).toBe("DISABLED");
      await expect(
        createLessonMeetLink(teacher(a), lesson.id, { version: 0 }),
      ).rejects.toMatchObject({ code: "GOOGLE_NOT_CONFIGURED" });
    } finally {
      await setSetting("integrations.google_meet_enabled", true);
    }
  });
});
