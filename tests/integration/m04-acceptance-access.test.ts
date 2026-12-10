import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  completeUpload,
  createShares,
  createUpload,
  processUploadedObject,
  provisionTeacher,
  revokeShare,
  serveMyShareFile,
} from "@qllh/services";
import {
  m04Bucket,
  m04Storage,
} from "../../backend/services/src/m04/storage/s3";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";
import { m03Class, m03Membership, m03Student } from "../support/m03-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let teacher: { userId: string; workspaceId: string };
const teacherActor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: randomUUID(),
});

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên nghiệm thu ${suffix}`,
      email: ids.email("access"),
      phoneE164: `+847${String(Date.now()).slice(-6)}01`,
      workspaceName: `M04 access ${suffix}`,
      workspaceSlug: `m04-access-${suffix}`,
    },
  );
});

afterAll(async () => {
  if (teacher) {
    const page = await m04Storage.send(
      new ListObjectsV2Command({
        Bucket: m04Bucket(),
        Prefix: `ws/${teacher.workspaceId}/`,
      }),
    );
    for (const item of page.Contents ?? []) {
      if (item.Key)
        await m04Storage.send(
          new DeleteObjectCommand({ Bucket: m04Bucket(), Key: item.Key }),
        );
    }
  }
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

describe("AT-020: quyền tệp được kiểm lại cho từng yêu cầu Range", () => {
  it("trả đúng byte trước thu hồi và từ chối ngay yêu cầu Range kế tiếp", async () => {
    const classroom = await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: suffix.slice(0, 5),
    });
    const { user, student } = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix,
      name: "access-student",
      code: `HV${suffix.slice(0, 6)}`,
    });
    const membership = await m03Membership(owner, {
      workspaceId: teacher.workspaceId,
      classId: classroom.id,
      studentId: student.id,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
    });
    const body = Buffer.from(
      "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n",
    );
    const ticket = await createUpload(teacherActor(), {
      purpose: "DOCUMENT_FILE",
      name: "Nghiệm thu Range.pdf",
      bytes: body.length,
      declaredMime: "application/pdf",
      context: {},
    });
    const put = await fetch(ticket.url!, {
      method: "PUT",
      headers: { "content-type": "application/pdf" },
      body: new Uint8Array(body),
    });
    expect(put.ok).toBe(true);
    await completeUpload(teacherActor(), ticket.uploadId, {});
    await processUploadedObject({
      assetId: ticket.uploadId,
      workspaceId: teacher.workspaceId,
      requestId: ids.requestId,
    });
    const version = await owner.documentVersion.findFirstOrThrow({
      where: { assetId: ticket.uploadId },
    });
    const shared = await createShares(teacherActor(), {
      versionId: version.id,
      classIds: [classroom.id],
    });
    const shareId = shared.results[0]!.shareId!;
    const studentActor = {
      id: user.id,
      role: "STUDENT" as const,
      email: user.email,
      requestId: randomUUID(),
    };
    const request = () =>
      serveMyShareFile(
        studentActor,
        { membershipId: membership.id, shareId },
        { mode: "inline", range: "bytes=0-4" },
      );
    const before = await request();
    expect(before.kind).toBe("stream");
    if (before.kind === "stream") {
      expect(before.status).toBe(206);
      expect(before.headers["Content-Range"]).toBe(`bytes 0-4/${body.length}`);
      const chunks: Buffer[] = [];
      for await (const chunk of before.body)
        chunks.push(Buffer.from(chunk as Uint8Array));
      expect(Buffer.concat(chunks).toString()).toBe("%PDF-");
    }
    await revokeShare(teacherActor(), shareId, { reason: "Nghiệm thu" });
    await expect(request()).rejects.toMatchObject({ code: "FILE_NOT_FOUND" });
  });
});
