import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  cancelUpload,
  createUpload,
  provisionTeacher,
  registerPurposeGuard,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let teacher: { userId: string; workspaceId: string };
const actor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const request = (
  name: string,
  bytes: number,
  declaredMime: string,
  purpose: "DOCUMENT_FILE" | "JOURNAL_IMAGE" = "DOCUMENT_FILE",
) => createUpload(actor(), { purpose, name, bytes, declaredMime, context: {} });

beforeAll(async () => {
  registerPurposeGuard("DOCUMENT_FILE", async () => undefined);
  teacher = await provisionTeacher(
    { id: await fixtureAdmin(suffix), role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("at019"),
      phoneE164: `+848${String(Date.now()).slice(-6)}01`,
      workspaceName: `AT019 ${suffix}`,
      workspaceSlug: `at019-${suffix}`,
    },
  );
});
afterAll(async () => {
  await cleanupFixtures(suffix);
});

describe("AT-019 — cấp URL và quota trên PostgreSQL/RustFS", () => {
  it("AT-019 MIME khai báo giả bị từ chối trước khi dự trữ", async () => {
    const before = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    await expect(request("bai.pdf", 100, "text/plain")).rejects.toMatchObject({
      code: "TYPE_MISMATCH",
    });
    expect(
      (
        await owner.workspaceUsage.findUniqueOrThrow({
          where: { workspaceId: teacher.workspaceId },
        })
      ).reservedBytes,
    ).toBe(before.reservedBytes);
  });

  it.each([
    ["anh.gif", 10_000_001, "image/gif", "DOCUMENT_FILE"],
    ["video.mp4", 200_000_001, "video/mp4", "DOCUMENT_FILE"],
    ["anh.png", 20_000_001, "image/png", "JOURNAL_IMAGE"],
  ] as const)(
    "AT-019 %s vượt trần byte → FILE_TOO_LARGE ngay lúc xin URL",
    async (name, bytes, mime, purpose) => {
      await expect(request(name, bytes, mime, purpose)).rejects.toMatchObject({
        code: "FILE_TOO_LARGE",
      });
    },
  );

  it.each(["doc", "xls", "ppt"])(
    "AT-019 Office đời cũ .%s → FILE_TYPE_BLOCKED",
    async (extension) => {
      await expect(
        request(`cu.${extension}`, 100, "application/octet-stream"),
      ).rejects.toMatchObject({ code: "FILE_TYPE_BLOCKED" });
    },
  );

  it("AT-019 hai dự trữ sát quota, lặp 20 lần, chỉ một thắng và bộ đếm đúng", async () => {
    const before = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    const limit = await owner.workspaceLimit.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    await owner.workspaceLimit.update({
      where: { workspaceId: teacher.workspaceId },
      data: { storageBytes: before.readyBytes + before.reservedBytes + 1n },
    });
    try {
      for (let index = 0; index < 20; index++) {
        const outcomes = await Promise.allSettled([
          request(`race-${index}-a.pdf`, 1, "application/pdf"),
          request(`race-${index}-b.pdf`, 1, "application/pdf"),
        ]);
        const won = outcomes.filter(
          (
            item,
          ): item is PromiseFulfilledResult<
            Awaited<ReturnType<typeof request>>
          > => item.status === "fulfilled",
        );
        expect(won).toHaveLength(1);
        expect(
          (
            await owner.workspaceUsage.findUniqueOrThrow({
              where: { workspaceId: teacher.workspaceId },
            })
          ).reservedBytes,
        ).toBe(before.reservedBytes + 1n);
        await cancelUpload(actor(), won[0]!.value.uploadId);
        expect(
          (
            await owner.workspaceUsage.findUniqueOrThrow({
              where: { workspaceId: teacher.workspaceId },
            })
          ).reservedBytes,
        ).toBe(before.reservedBytes);
      }
    } finally {
      await owner.workspaceLimit.update({
        where: { workspaceId: teacher.workspaceId },
        data: { storageBytes: limit.storageBytes },
      });
    }
  });
});
