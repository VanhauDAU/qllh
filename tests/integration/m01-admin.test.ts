import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabaseClient, db } from "@qllh/database";
import {
  changeWorkspaceSlug,
  isVirusScanEnabled,
  updateSystemSetting,
  listAuditEvents,
  searchTeachers,
  searchWorkspaces,
  updateWorkspaceQuota,
  updateWorkspaceTheme,
} from "@qllh/services";

/*
 * Kiểm thử tích hợp M01 phía quản trị/workspace trên Postgres thật (có RLS).
 * Dữ liệu do test tự tạo bằng owner client và được dọn sạch sau khi chạy.
 */
const url = new URL(process.env.DATABASE_URL!);
url.username = "qllh";
url.password = process.env.DB_PASSWORD!;
const owner = createDatabaseClient(url.toString());

const suffix = randomUUID().slice(0, 8);
// Chỉ có một Admin hoạt động: dùng Admin sẵn có, hoặc tạo tạm nếu chưa có.
let adminId = `it-admin-${suffix}`;
let createdAdmin = false;
const teacherA = `it-teacher-a-${suffix}`;
const teacherB = `it-teacher-b-${suffix}`;
const wsA = `it-ws-a-${suffix}`;
const wsB = `it-ws-b-${suffix}`;
const teacherIds = [teacherA, teacherB];
// Tài khoản ACTIVE bắt buộc đã xác minh email và có số điện thoại.
const phone = (n: number) => `+849${String(Date.now()).slice(-7)}${n}`;

const actor = (id: string, role: "ADMIN" | "TEACHER") => ({
  id,
  role,
  requestId: `it-${suffix}`,
});

beforeAll(async () => {
  const existing = await owner.user.findFirst({
    where: { role: "ADMIN", status: { not: "DELETED" } },
    select: { id: true },
  });
  if (existing) adminId = existing.id;
  else {
    await owner.user.create({
      data: {
        id: adminId,
        name: "IT Admin",
        email: `${adminId}@example.invalid`,
        role: "ADMIN",
        status: "ACTIVE",
        emailVerified: true,
        phoneE164: phone(1),
      },
    });
    createdAdmin = true;
  }
  await owner.user.createMany({
    data: [
      {
        id: teacherA,
        name: `Giáo viên A ${suffix}`,
        email: `${teacherA}@example.invalid`,
        role: "TEACHER",
        status: "ACTIVE",
        emailVerified: true,
        phoneE164: phone(2),
      },
      {
        id: teacherB,
        name: `Giáo viên B ${suffix}`,
        email: `${teacherB}@example.invalid`,
        role: "TEACHER",
        status: "ACTIVE",
        emailVerified: true,
        phoneE164: phone(3),
      },
    ],
  });
  await owner.workspace.createMany({
    data: [
      { id: wsA, ownerId: teacherA, slug: wsA, name: `Lớp A ${suffix}` },
      { id: wsB, ownerId: teacherB, slug: wsB, name: `Lớp B ${suffix}` },
    ],
  });
  await owner.workspaceLimit.createMany({
    data: [{ workspaceId: wsA }, { workspaceId: wsB }],
  });
  await owner.teacherProvisioning.createMany({
    data: [
      {
        id: `it-prov-a-${suffix}`,
        userId: teacherA,
        workspaceId: wsA,
        createdById: adminId,
        tokenHash: `it-token-a-${suffix}`,
        expiresAt: new Date(Date.now() + 60_000),
        status: "ACTIVATED",
      },
      {
        id: `it-prov-b-${suffix}`,
        userId: teacherB,
        workspaceId: wsB,
        createdById: adminId,
        tokenHash: `it-token-b-${suffix}`,
        expiresAt: new Date(Date.now() + 60_000),
        status: "ACTIVATED",
      },
    ],
  });
});

afterAll(async () => {
  await owner.auditEvent.deleteMany({
    where: {
      OR: [
        { actorId: { in: teacherIds } },
        { requestId: `it-${suffix}` },
        { workspaceId: { in: [wsA, wsB] } },
      ],
    },
  });
  await owner.workspaceSlugHistory.deleteMany({
    where: { workspaceId: { in: [wsA, wsB] } },
  });
  await owner.teacherProvisioning.deleteMany({
    where: { userId: { in: [teacherA, teacherB] } },
  });
  await owner.workspace.deleteMany({ where: { id: { in: [wsA, wsB] } } });
  await owner.user.deleteMany({
    where: { id: { in: createdAdmin ? [...teacherIds, adminId] : teacherIds } },
  });
  await owner.$disconnect();
  await db.$disconnect();
});

describe("workspace theme (WS-019)", () => {
  it("saves a normalised colour and audits the change", async () => {
    const result = await updateWorkspaceTheme(actor(teacherA, "TEACHER"), wsA, {
      brandColor: "#1D64B8",
    });
    expect(result.brandColor).toBe("#1d64b8");
    const audit = await owner.auditEvent.findFirst({
      where: { workspaceId: wsA, action: "workspace.theme.updated" },
    });
    expect(audit?.after).toEqual({ brandColor: "#1d64b8" });

    const reset = await updateWorkspaceTheme(actor(teacherA, "TEACHER"), wsA, {
      brandColor: null,
    });
    expect(reset.brandColor).toBeNull();
  });

  it("rejects CSS that is not a hex colour", async () => {
    await expect(
      updateWorkspaceTheme(actor(teacherA, "TEACHER"), wsA, {
        brandColor: "red;}body{display:none",
      }),
    ).rejects.toThrow();
  });

  it("does not let a teacher theme another teacher's workspace", async () => {
    await expect(
      updateWorkspaceTheme(actor(teacherB, "TEACHER"), wsA, {
        brandColor: "#334155",
      }),
    ).rejects.toMatchObject({ code: "WORKSPACE_NOT_FOUND" });
  });
});

describe("workspace slug", () => {
  it("refuses a slug that another workspace already uses", async () => {
    await expect(
      changeWorkspaceSlug(actor(teacherA, "TEACHER"), wsA, wsB),
    ).rejects.toMatchObject({ code: "SLUG_ALREADY_EXISTS" });
  });
});

describe("admin directory", () => {
  it("finds teachers by name and marks admin-created ones", async () => {
    const page = await searchTeachers(actor(adminId, "ADMIN"), {
      query: `Giáo viên A ${suffix}`,
    });
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({ id: teacherA, source: "admin" });
  });

  it("lists workspaces with owner and usage ratio", async () => {
    const page = await searchWorkspaces(actor(adminId, "ADMIN"), {
      query: suffix,
    });
    expect(page.items.map((item) => item.id).sort()).toEqual([wsA, wsB]);
    expect(page.items[0]).toHaveProperty("usageRatio");
  });

  it("is admin-only", async () => {
    await expect(
      searchTeachers(actor(teacherA, "TEACHER"), {}),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("workspace limits (optimistic locking)", () => {
  it("updates limits once and rejects a stale second write", async () => {
    const input = {
      workspaceId: wsB,
      storageBytes: 10_000_000_000,
      courseLimit: 120,
      expectedVersion: 1,
      reason: "Integration test",
    };
    await updateWorkspaceQuota(actor(adminId, "ADMIN"), input);
    const limits = await owner.workspaceLimit.findUnique({
      where: { workspaceId: wsB },
    });
    expect(limits).toMatchObject({ courseLimit: 120, version: 2 });

    await expect(
      updateWorkspaceQuota(actor(adminId, "ADMIN"), input),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
  });

  it("shows the change in the audit log with a filterable action", async () => {
    const events = await listAuditEvents(actor(adminId, "ADMIN"), {
      action: "workspace.quota.updated",
    });
    expect(
      events.items.some(
        (event) => event.targetId === wsB && event.actorId === adminId,
      ),
    ).toBe(true);
  });
});

describe("virus scan switch (ADMIN-017)", () => {
  const key = "media.virus_scan_enabled";
  it("lets the admin turn scanning off and on, and restores the old value", async () => {
    // Cấu hình là toàn hệ thống: giữ lại giá trị hiện tại để trả về sau test.
    const before = await owner.systemSettingOverride.findFirst({
      where: { key, scope: "SYSTEM", scopeId: null },
    });
    // Công tắc chỉ có tác dụng khi có máy quét; env mẫu/CI đặt VIRUS_SCANNER=none.
    const scanner = process.env.VIRUS_SCANNER;
    process.env.VIRUS_SCANNER = "clamav";
    try {
      const off = await updateSystemSetting(actor(adminId, "ADMIN"), {
        key,
        value: false,
        reason: "Bảo trì máy quét",
        expectedVersion: before?.version,
      });
      expect(await isVirusScanEnabled()).toBe(false);
      await updateSystemSetting(actor(adminId, "ADMIN"), {
        key,
        value: "true",
        reason: "Máy quét chạy lại",
        expectedVersion: off.version,
      });
      expect(await isVirusScanEnabled()).toBe(true);
      await expect(
        updateSystemSetting(actor(teacherA, "TEACHER"), {
          key,
          value: false,
          reason: "Không được phép",
        }),
      ).rejects.toThrow();
      await expect(
        updateSystemSetting(actor(adminId, "ADMIN"), {
          key,
          value: "maybe",
          reason: "Giá trị lạ",
        }),
      ).rejects.toThrow();
      // Không triển khai máy quét thì quét luôn tắt, bất kể công tắc đang bật.
      process.env.VIRUS_SCANNER = "none";
      expect(await isVirusScanEnabled()).toBe(false);
    } finally {
      if (scanner === undefined) delete process.env.VIRUS_SCANNER;
      else process.env.VIRUS_SCANNER = scanner;
      if (before)
        await owner.systemSettingOverride.update({
          where: { id: before.id },
          data: {
            value: before.value ?? true,
            version: before.version,
            reason: before.reason,
            createdById: before.createdById,
          },
        });
      else await owner.systemSettingOverride.deleteMany({ where: { key } });
    }
  });
});
