/**
 * Luồng công khai (thiết kế 8.3, SQ-M02-04, Q02, Q08): xem lớp, gửi đơn,
 * xác minh email, liên kết xem đơn và phiên khách. Mọi phản hồi cho khách
 * trung tính: không lộ email đã có đơn/tài khoản hay chưa.
 */
import { db, m02ContextTransaction, type Prisma } from "@qllh/database";
import {
  accessLinkRequestSchema,
  admissionFormConfigSchema,
  applicationSubmitSchema,
  applicationSupplementSchema,
  defaultAdmissionFormConfig,
  DomainError,
  effectiveAdmission,
  M02_LIMITS,
  M02_POLICY_VERSIONS,
  openApplicationStatuses,
  toSearchText,
  type AdmissionFormConfig,
} from "@qllh/domain";
import {
  addSeconds,
  assertExpectedVersion,
  jsonObject,
} from "../../m01/shared";
import { nextCode } from "../shared/codes";
import { dbNow, withCapacityLock } from "../shared/coordinator";
import { m02Error } from "../shared/errors";
import { feeTermsView } from "../shared/fees";
import { M02_EVENTS } from "../shared/events";
import { readM02NumberSetting } from "../shared/settings";
import { record } from "./common";
import {
  appendWaitlist,
  classAvailability,
  endWaitlist,
  waitlistHasRoom,
  waitlistPosition,
} from "./placement";
import {
  consumeRateLimit,
  hashToken,
  rateKeys,
  signApplicantSession,
  type ApplicantSession,
} from "./security";
import { currentFormVersion } from "./settings";

const NEUTRAL = { status: "CHECK_EMAIL" as const };

async function resolvePublicClass(slug: string, classCode: string) {
  const [row] = await db.$queryRaw<
    Array<{ workspaceId: string; classId: string }>
  >`
    SELECT * FROM m02_public_class(${slug}, ${classCode})`;
  if (!row) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
  return row;
}

function formConfig(value: unknown): AdmissionFormConfig {
  const parsed = admissionFormConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : defaultAdmissionFormConfig;
}

// ---------------------------------------------------------------------------
// Trang tuyển sinh công khai
// ---------------------------------------------------------------------------

export async function getPublicClass(
  slug: string,
  classCode: string,
  requestId: string,
) {
  const { workspaceId, classId } = await resolvePublicClass(slug, classCode);
  return m02ContextTransaction(
    { role: "PUBLIC_ADMISSION", workspaceId, requestId },
    async (tx) => {
      const [workspace, classroom, form] = await Promise.all([
        tx.workspace.findUniqueOrThrow({
          where: { id: workspaceId },
          select: { name: true, status: true },
        }),
        tx.classroom.findUniqueOrThrow({
          where: { id: classId },
          include: { course: { select: { name: true } } },
        }),
        currentFormVersion(tx, workspaceId, classId),
      ]);
      const now = await dbNow(tx);
      const effective = effectiveAdmission(
        {
          classStatus: classroom.status,
          workspaceActive: workspace.status === "ACTIVE",
          admissionStatus: classroom.admissionStatus,
          opensAt: classroom.admissionOpensAt,
          closesAt: classroom.admissionClosesAt,
        },
        now,
      );
      const available = await publicAvailability(
        tx,
        workspaceId,
        classId,
        classroom.capacity,
        now,
      );
      const waitlistOpen = await waitlistHasRoom(tx, workspaceId, classId);
      return {
        workspaceName: workspace.name,
        classCode: classroom.code,
        className: classroom.name,
        courseName: classroom.course.name,
        description: classroom.description,
        mode: classroom.mode,
        expectedStart: classroom.expectedStart,
        expectedEnd: classroom.expectedEnd,
        timezone: classroom.timezone,
        fee: classroom.showFee ? classroom.baseFee : null,
        feeUnit: classroom.showFee ? classroom.feeUnit : null,
        feePolicy: classroom.showFee
          ? feeTermsView(classroom).feePolicy
          : null,
        admission: effective,
        opensAt: classroom.admissionOpensAt,
        closesAt: classroom.admissionClosesAt,
        seats:
          classroom.seatDisplay === "EXACT"
            ? { display: "EXACT" as const, available }
            : {
                display: "STATUS_ONLY" as const,
                available: available > 0 ? null : 0,
              },
        // Q02: lớp đầy và danh sách chờ đầy thì chặn gửi đơn.
        acceptingApplications:
          effective === "OPEN" && (available > 0 || waitlistOpen),
        waitlistFull: available === 0 && !waitlistOpen,
        form: form ? { id: form.id, config: formConfig(form.config) } : null,
      };
    },
  );
}

async function publicAvailability(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
  capacity: number,
  now: Date,
) {
  const [active, paused, holds] = await Promise.all([
    tx.membership.count({ where: { workspaceId, classId, status: "ACTIVE" } }),
    tx.membership.count({
      where: { workspaceId, classId, status: "PAUSED", keepSeat: true },
    }),
    tx.seatHold.count({
      where: { workspaceId, classId, status: "HELD", expiresAt: { gt: now } },
    }),
  ]);
  return Math.max(0, capacity - active - paused - holds);
}

// ---------------------------------------------------------------------------
// Gửi đơn (khách)
// ---------------------------------------------------------------------------

type SubmitContext = { ip: string; requestId: string };

/** Lọc dữ liệu theo form version: trường tắt bị bỏ, câu hỏi bắt buộc phải có. */
export function applyFormConfig(
  config: AdmissionFormConfig,
  input: {
    chineseName?: string | null;
    birthDate?: string | null;
    level?: string | null;
    goals?: string | null;
    experience?: string | null;
    availability?: string | null;
    questions?: string | null;
    customAnswers?: Record<string, string>;
  },
) {
  const on = (field: keyof AdmissionFormConfig["fields"]) =>
    config.fields[field] === true;
  const answers: Record<string, string> = {};
  const missing: string[] = [];
  for (const question of config.customQuestions) {
    const answer = input.customAnswers?.[question.id]?.trim() ?? "";
    if (answer) answers[question.id] = answer;
    else if (question.required) missing.push(`customAnswers.${question.id}`);
  }
  const unknown = Object.keys(input.customAnswers ?? {}).filter(
    (id) => !config.customQuestions.some((question) => question.id === id),
  );
  if (missing.length > 0 || unknown.length > 0)
    throw new DomainError("VALIDATION_FAILED", undefined, 400, {
      fields: [...missing, ...unknown.map((id) => `customAnswers.${id}`)],
    });
  return {
    chineseName: on("chineseName") ? (input.chineseName ?? null) : null,
    birthDate:
      on("birthDate") && input.birthDate
        ? new Date(`${input.birthDate}T00:00:00Z`)
        : null,
    level: on("level") ? (input.level ?? null) : null,
    goals: on("goals") ? (input.goals ?? null) : null,
    experience: on("experience") ? (input.experience ?? null) : null,
    availability: on("availability") ? (input.availability ?? null) : null,
    questions: on("questions") ? (input.questions ?? null) : null,
    customAnswers:
      Object.keys(answers).length > 0 ? jsonObject(answers) : undefined,
  };
}

export async function submitPublicApplication(
  slug: string,
  classCode: string,
  rawInput: unknown,
  context: SubmitContext,
) {
  // Honeypot: bot điền trường ẩn → trả lời như thành công, không ghi gì.
  const honeypot = (rawInput as { website?: unknown } | null)?.website;
  if (typeof honeypot === "string" && honeypot.length > 0) return NEUTRAL;
  const input = applicationSubmitSchema.parse(rawInput);
  const { workspaceId, classId } = await resolvePublicClass(slug, classCode);

  const limits = await db.$transaction(async (tx) => ({
    email: await readM02NumberSetting(
      tx,
      "admission.applications_per_email_24h",
    ),
    ip: await readM02NumberSetting(tx, "admission.applications_per_ip_hour"),
    workspace: await readM02NumberSetting(
      tx,
      "admission.applications_per_workspace_24h",
    ),
  }));
  await consumeRateLimit(rateKeys.ip(context.ip), limits.ip, 3600);
  await consumeRateLimit(rateKeys.email(input.email), limits.email, 86400);
  await consumeRateLimit(
    rateKeys.workspace(workspaceId),
    limits.workspace,
    86400,
  );

  try {
    return await m02ContextTransaction(
      { role: "PUBLIC_ADMISSION", workspaceId, requestId: context.requestId },
      async (tx) => {
        const now = await dbNow(tx);
        const [classroom, workspace, form] = await Promise.all([
          tx.classroom.findUniqueOrThrow({ where: { id: classId } }),
          tx.workspace.findUniqueOrThrow({
            where: { id: workspaceId },
            select: { status: true },
          }),
          currentFormVersion(tx, workspaceId, classId),
        ]);
        const effective = effectiveAdmission(
          {
            classStatus: classroom.status,
            workspaceActive: workspace.status === "ACTIVE",
            admissionStatus: classroom.admissionStatus,
            opensAt: classroom.admissionOpensAt,
            closesAt: classroom.admissionClosesAt,
          },
          now,
        );
        if (effective !== "OPEN" || !form) throw m02Error("ADMISSION_CLOSED");
        if (form.id !== input.formVersionId)
          throw m02Error("APPLICATION_STATE_INVALID", {
            reason: "FORM_CHANGED",
          });
        const available = await publicAvailability(
          tx,
          workspaceId,
          classId,
          classroom.capacity,
          now,
        );
        if (
          available === 0 &&
          !(await waitlistHasRoom(tx, workspaceId, classId))
        )
          throw m02Error("WAITLIST_FULL");

        // Đơn hiện hành / bị từ chối gần đây: không tạo mới, gửi liên kết xem đơn.
        const existing = await tx.application.findFirst({
          where: { workspaceId, classId, emailNormalized: input.email },
          orderBy: { submittedAt: "desc" },
        });
        const rejectDays = await readM02NumberSetting(
          tx,
          "admission.reject_reapply_days",
        );
        const blocking =
          existing &&
          ((openApplicationStatuses as readonly string[]).includes(
            existing.status,
          ) ||
            (existing.status === "REJECTED" &&
              (existing.reviewedAt ?? existing.updatedAt).getTime() +
                rejectDays * 86400_000 >
                now.getTime()));
        if (existing && blocking) {
          if (existing.status !== "UNVERIFIED")
            await issueAccessToken(
              tx,
              workspaceId,
              existing.id,
              now,
              context.requestId,
            );
          return NEUTRAL;
        }

        const fields = applyFormConfig(formConfig(form.config), input);
        const application = await tx.application.create({
          data: {
            workspaceId,
            classId,
            formVersionId: form.id,
            emailNormalized: input.email,
            name: input.name,
            phoneE164: input.phoneE164,
            ...fields,
            searchText: toSearchText(
              input.name,
              input.email,
              fields.chineseName,
            ),
            privacyVersion: M02_POLICY_VERSIONS.privacy,
            termsAcceptedAt: now,
            marketingConsent: input.marketingConsent,
            locale: input.locale,
            submittedAt: now,
          },
        });
        // createMany: không RETURNING (khách không có quyền SELECT revision).
        await tx.applicationRevision.createMany({
          data: {
            workspaceId,
            applicationId: application.id,
            revision: 1,
            kind: "SUBMITTED",
            payload: jsonObject({
              formVersionId: form.id,
              ...fields,
              birthDate: input.birthDate ?? null,
            }),
          },
        });
        await tx.consentRecord.createMany({
          data: [
            {
              applicationId: application.id,
              purpose: "ADMISSION_TERMS",
              policyVersion: M02_POLICY_VERSIONS.admissionTerms,
              status: "GRANTED",
            },
            {
              applicationId: application.id,
              purpose: "PRIVACY",
              policyVersion: M02_POLICY_VERSIONS.privacy,
              status: "GRANTED",
            },
            {
              applicationId: application.id,
              purpose: "MARKETING",
              policyVersion: M02_POLICY_VERSIONS.marketing,
              status: input.marketingConsent ? "GRANTED" : "DENIED",
            },
          ],
        });
        const token = await tx.applicationToken.create({
          data: {
            workspaceId,
            applicationId: application.id,
            purpose: "VERIFY",
            expiresAt: addSeconds(now, M02_LIMITS.verifyTokenSeconds),
          },
        });
        await record(tx, {
          event: M02_EVENTS.applicationVerificationRequested,
          workspaceId,
          targetType: "Application",
          targetId: application.id,
          requestId: context.requestId,
          dedupeKey: `${M02_EVENTS.applicationVerificationRequested}:${application.id}:v${token.tokenVersion}`,
          payload: {
            applicationId: application.id,
            tokenVersion: token.tokenVersion,
          },
        });
        return NEUTRAL;
      },
    );
  } catch (error) {
    // Hai lần gửi song song cùng email: lần sau đụng partial unique → trung tính.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    )
      return NEUTRAL;
    throw error;
  }
}

/** Cấp (xoay) token xem đơn 60 phút; worker sinh token thô khi gửi email. */
async function issueAccessToken(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  applicationId: string,
  now: Date,
  requestId: string,
) {
  const expiresAt = addSeconds(now, M02_LIMITS.accessLinkSeconds);
  const token = await tx.applicationToken.upsert({
    where: {
      workspaceId_applicationId_purpose: {
        workspaceId,
        applicationId,
        purpose: "ACCESS",
      },
    },
    create: { workspaceId, applicationId, purpose: "ACCESS", expiresAt },
    update: {
      tokenVersion: { increment: 1 },
      tokenHash: null,
      usedAt: null,
      expiresAt,
    },
  });
  await record(tx, {
    event: M02_EVENTS.applicationAccessRequested,
    workspaceId,
    targetType: "Application",
    targetId: applicationId,
    requestId,
    dedupeKey: `${M02_EVENTS.applicationAccessRequested}:${applicationId}:v${token.tokenVersion}`,
    payload: { applicationId, tokenVersion: token.tokenVersion },
  });
}

// ---------------------------------------------------------------------------
// Xác minh email
// ---------------------------------------------------------------------------

type TokenRow = {
  workspaceId: string;
  applicationId: string;
  purpose: "VERIFY" | "ACCESS";
  tokenVersion: number;
  expiresAt: Date;
  usedAt: Date | null;
};

async function lookupToken(token: string, purpose: TokenRow["purpose"]) {
  const [row] = await db.$queryRaw<TokenRow[]>`
    SELECT * FROM m02_application_token(${hashToken(token)})`;
  if (!row || row.purpose !== purpose)
    throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);
  return row;
}

export async function verifyApplication(token: string, requestId: string) {
  const row = await lookupToken(token, "VERIFY");
  const classId = await m02ContextTransaction(
    { role: "SYSTEM", workspaceId: row.workspaceId, requestId },
    async (tx) =>
      (
        await tx.application.findUniqueOrThrow({
          where: { id: row.applicationId },
          select: { classId: true },
        })
      ).classId,
  );
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId: row.workspaceId, requestId },
    (tx) =>
      withCapacityLock(
        tx,
        { workspaceId: row.workspaceId, classIds: [classId] },
        async (lock) => {
          const tokenRow = await tx.applicationToken.findFirst({
            where: {
              workspaceId: row.workspaceId,
              applicationId: row.applicationId,
              purpose: "VERIFY",
              tokenHash: hashToken(token),
            },
          });
          const application = await tx.application.findUniqueOrThrow({
            where: { id: row.applicationId },
          });
          // Đã xác minh trước đó (bấm lại link): trả kết quả hiện tại.
          if (application.status !== "UNVERIFIED")
            return { status: application.status, code: application.code };
          if (!tokenRow || tokenRow.usedAt || tokenRow.expiresAt <= lock.now)
            throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);
          await tx.applicationToken.update({
            where: { id: tokenRow.id },
            data: { usedAt: lock.now },
          });
          return placeApplication(tx, lock, application, {
            requestId,
            actorId: undefined,
          });
        },
      ),
  );
}

/**
 * Đặt đơn vừa xác minh (hoặc học viên đăng nhập vừa gửi) theo chỗ trống,
 * gắn tài khoản Student nếu email trùng, cấp mã DK.
 */
export async function placeApplication(
  tx: Prisma.TransactionClient,
  lock: Parameters<Parameters<typeof withCapacityLock>[2]>[0],
  application: {
    id: string;
    workspaceId: string;
    classId: string;
    emailNormalized: string;
    userId: string | null;
    version: number;
  },
  meta: { requestId: string; actorId?: string },
) {
  const { workspaceId, classId } = application;
  const classroom = lock.classes.get(classId)!;
  const workspaceActive = lock.workspace.status === "ACTIVE";
  const full = await tx.classroom.findUniqueOrThrow({ where: { id: classId } });
  const effective = effectiveAdmission(
    {
      classStatus: classroom.status,
      workspaceActive,
      admissionStatus: full.admissionStatus,
      opensAt: full.admissionOpensAt,
      closesAt: full.admissionClosesAt,
    },
    lock.now,
  );
  let userId = application.userId;
  if (!userId) {
    const student = await tx.user.findFirst({
      where: { email: application.emailNormalized, role: "STUDENT" },
      select: { id: true },
    });
    const clash =
      student &&
      (await tx.application.findFirst({
        where: {
          workspaceId,
          classId,
          userId: student.id,
          status: { in: [...openApplicationStatuses] },
          id: { not: application.id },
        },
        select: { id: true },
      }));
    if (student && !clash) userId = student.id;
  }
  const member = await tx.membership.findFirst({
    where: {
      workspaceId,
      classId,
      status: { in: ["ACTIVE", "PAUSED"] },
      student: userId
        ? { userId }
        : { user: { email: application.emailNormalized } },
    },
    select: { id: true },
  });

  let status: "PENDING" | "WAITLISTED" | "CANCELLED";
  let publicReason: string | null = null;
  if (effective !== "OPEN") {
    status = "CANCELLED";
    publicReason = "ADMISSION_CLOSED";
  } else if (member) {
    status = "CANCELLED";
    publicReason = "ALREADY_MEMBER";
  } else if ((await classAvailability(tx, lock, classId)) > 0)
    status = "PENDING";
  else if (await waitlistHasRoom(tx, workspaceId, classId))
    status = "WAITLISTED";
  else {
    status = "CANCELLED";
    publicReason = "WAITLIST_FULL";
  }

  const code = await nextCode(tx, workspaceId, "DK");
  const updated = await tx.application.update({
    where: { id: application.id },
    data: {
      status,
      code,
      userId,
      verifiedAt: lock.now,
      publicReason,
      version: { increment: 1 },
    },
  });
  if (status === "WAITLISTED")
    await appendWaitlist(tx, {
      workspaceId,
      classId,
      applicationId: application.id,
      now: lock.now,
    });
  await record(tx, {
    event: M02_EVENTS.applicationVerified,
    actorId: meta.actorId,
    workspaceId,
    targetType: "Application",
    targetId: application.id,
    requestId: meta.requestId,
    dedupeKey: `${M02_EVENTS.applicationVerified}:${application.id}`,
    after: { status, code },
    payload: { applicationId: application.id, classId, status },
  });
  return { status: updated.status, code: updated.code };
}

// ---------------------------------------------------------------------------
// Liên kết xem đơn (Q08) và phiên khách
// ---------------------------------------------------------------------------

export async function requestApplicationAccessLink(
  rawInput: unknown,
  context: SubmitContext,
) {
  const input = accessLinkRequestSchema.parse(rawInput);
  await consumeRateLimit(rateKeys.access(input.email), 5, 3600);
  await consumeRateLimit(rateKeys.ip(context.ip), 20, 3600);
  const [workspace] = await db.$queryRaw<Array<{ workspaceId: string }>>`
    SELECT "workspaceId" FROM m02_workspace_by_slug(${input.slug})`;
  if (!workspace) return NEUTRAL;
  await m02ContextTransaction(
    {
      role: "PUBLIC_ADMISSION",
      workspaceId: workspace.workspaceId,
      requestId: context.requestId,
    },
    async (tx) => {
      const application = await tx.application.findFirst({
        where: {
          workspaceId: workspace.workspaceId,
          code: input.code,
          emailNormalized: input.email,
        },
        select: { id: true },
      });
      if (application)
        await issueAccessToken(
          tx,
          workspace.workspaceId,
          application.id,
          await dbNow(tx),
          context.requestId,
        );
    },
  );
  return NEUTRAL;
}

/** Đổi token xem đơn (một lần) lấy phiên khách 30 phút cho đúng đơn đó. */
export async function openApplicationAccess(token: string, requestId: string) {
  const row = await lookupToken(token, "ACCESS");
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId: row.workspaceId, requestId },
    async (tx) => {
      const now = await dbNow(tx);
      const used = await tx.applicationToken.updateMany({
        where: {
          workspaceId: row.workspaceId,
          applicationId: row.applicationId,
          purpose: "ACCESS",
          tokenHash: hashToken(token),
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });
      if (used.count !== 1)
        throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);
      return signApplicantSession({
        applicationId: row.applicationId,
        workspaceId: row.workspaceId,
      });
    },
  );
}

function applicantContext(session: ApplicantSession, requestId: string) {
  return {
    role: "APPLICANT" as const,
    workspaceId: session.workspaceId,
    applicationId: session.applicationId,
    requestId,
  };
}

/** DTO đơn cho chính người nộp: không ghi chú nội bộ, lý do nội bộ. */
export async function getCurrentApplication(
  session: ApplicantSession,
  requestId: string,
) {
  return m02ContextTransaction(
    applicantContext(session, requestId),
    async (tx) => {
      const application = await tx.application.findUnique({
        where: { id: session.applicationId },
        include: {
          classroom: {
            select: {
              code: true,
              name: true,
              course: { select: { name: true } },
            },
          },
          formVersion: { select: { config: true } },
        },
      });
      if (!application) throw new DomainError("NOT_FOUND", undefined, 404);
      return {
        ...applicantView(application),
        waitlistPosition: await waitlistPosition(
          tx,
          session.workspaceId,
          application.id,
        ),
      };
    },
  );
}

export function applicantView(application: {
  id: string;
  code: string | null;
  status: string;
  name: string;
  emailNormalized: string;
  phoneE164: string;
  chineseName: string | null;
  birthDate: Date | null;
  level: string | null;
  goals: string | null;
  experience: string | null;
  availability: string | null;
  questions: string | null;
  customAnswers: Prisma.JsonValue;
  publicReason: string | null;
  submittedAt: Date;
  version: number;
  classroom: { code: string; name: string; course: { name: string } };
  formVersion: { config: Prisma.JsonValue };
}) {
  return {
    id: application.id,
    code: application.code,
    status: application.status,
    name: application.name,
    email: application.emailNormalized,
    phoneE164: application.phoneE164,
    chineseName: application.chineseName,
    birthDate: application.birthDate,
    level: application.level,
    goals: application.goals,
    experience: application.experience,
    availability: application.availability,
    questions: application.questions,
    customAnswers: application.customAnswers ?? {},
    publicReason: application.publicReason,
    submittedAt: application.submittedAt,
    version: application.version,
    classCode: application.classroom.code,
    className: application.classroom.name,
    courseName: application.classroom.course.name,
    form: formConfig(application.formVersion.config),
    editable:
      application.status === "PENDING" || application.status === "WAITLISTED",
  };
}

/** Sửa trường bổ sung (PENDING/WAITLISTED), ghi revision. Dùng chung cho Student. */
export async function updateApplicationSupplement(
  tx: Prisma.TransactionClient,
  applicationId: string,
  rawInput: unknown,
  meta: { actorId?: string; requestId: string },
) {
  const input = applicationSupplementSchema.parse(rawInput);
  const application = await tx.application.findUnique({
    where: { id: applicationId },
    include: { formVersion: { select: { config: true } } },
  });
  if (!application) throw new DomainError("NOT_FOUND", undefined, 404);
  if (application.status !== "PENDING" && application.status !== "WAITLISTED")
    throw m02Error("APPLICATION_STATE_INVALID");
  assertExpectedVersion(application.version, input.expectedVersion);
  const config = formConfig(application.formVersion.config);
  const fields = applyFormConfig(config, {
    chineseName:
      input.chineseName === undefined
        ? application.chineseName
        : input.chineseName,
    level: input.level === undefined ? application.level : input.level,
    goals: input.goals === undefined ? application.goals : input.goals,
    experience:
      input.experience === undefined
        ? application.experience
        : input.experience,
    availability:
      input.availability === undefined
        ? application.availability
        : input.availability,
    questions:
      input.questions === undefined ? application.questions : input.questions,
    customAnswers:
      input.customAnswers ??
      (application.customAnswers as Record<string, string> | null) ??
      {},
    birthDate: application.birthDate?.toISOString().slice(0, 10) ?? null,
  });
  const updated = await tx.application.update({
    where: { id: applicationId },
    data: {
      ...fields,
      searchText: toSearchText(
        application.name,
        application.emailNormalized,
        fields.chineseName,
      ),
      version: { increment: 1 },
    },
  });
  const revisions = await tx.applicationRevision.count({
    where: { applicationId },
  });
  await tx.applicationRevision.create({
    data: {
      workspaceId: application.workspaceId,
      applicationId,
      revision: revisions + 1,
      kind: "UPDATED",
      payload: jsonObject({ ...fields, birthDate: undefined }),
      actorId: meta.actorId,
    },
  });
  await record(tx, {
    event: M02_EVENTS.applicationUpdated,
    actorId: meta.actorId,
    workspaceId: application.workspaceId,
    targetType: "Application",
    targetId: applicationId,
    requestId: meta.requestId,
    dedupeKey: `${M02_EVENTS.applicationUpdated}:${applicationId}:${updated.version}`,
  });
  return updated;
}

export async function updateCurrentApplication(
  session: ApplicantSession,
  rawInput: unknown,
  requestId: string,
) {
  await m02ContextTransaction(applicantContext(session, requestId), (tx) =>
    updateApplicationSupplement(tx, session.applicationId, rawInput, {
      requestId,
    }),
  );
  return getCurrentApplication(session, requestId);
}

/** Rút đơn PENDING/WAITLISTED (ADMISSION-016: rút rồi được gửi lại ngay). */
export async function withdrawApplication(
  tx: Prisma.TransactionClient,
  application: {
    id: string;
    workspaceId: string;
    status: string;
    version: number;
  },
  meta: { actorId?: string; requestId: string; now: Date },
) {
  if (application.status !== "PENDING" && application.status !== "WAITLISTED")
    throw m02Error("APPLICATION_STATE_INVALID");
  const updated = await tx.application.updateMany({
    where: {
      id: application.id,
      status: application.status as "PENDING" | "WAITLISTED",
    },
    data: { status: "WITHDRAWN", version: { increment: 1 } },
  });
  if (updated.count !== 1) throw m02Error("APPLICATION_STATE_INVALID");
  await endWaitlist(
    tx,
    application.workspaceId,
    application.id,
    "WITHDRAWN",
    meta.now,
  );
  await record(tx, {
    event: M02_EVENTS.applicationWithdrawn,
    actorId: meta.actorId,
    workspaceId: application.workspaceId,
    targetType: "Application",
    targetId: application.id,
    requestId: meta.requestId,
    dedupeKey: `${M02_EVENTS.applicationWithdrawn}:${application.id}`,
    payload: { applicationId: application.id },
  });
}

export async function withdrawCurrentApplication(
  session: ApplicantSession,
  requestId: string,
) {
  // Đọc dưới APPLICANT (chứng minh quyền), ghi dưới SYSTEM vì phải sửa waitlist.
  const application = await m02ContextTransaction(
    applicantContext(session, requestId),
    (tx) => tx.application.findUnique({ where: { id: session.applicationId } }),
  );
  if (!application) throw new DomainError("NOT_FOUND", undefined, 404);
  await m02ContextTransaction(
    { role: "SYSTEM", workspaceId: session.workspaceId, requestId },
    async (tx) =>
      withdrawApplication(tx, application, { requestId, now: await dbNow(tx) }),
  );
  return getCurrentApplication(session, requestId);
}
