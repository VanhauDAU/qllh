import { randomUUID } from "node:crypto";
// sharp là dependency của @qllh/services (không thêm vào gốc).
import sharp from "../../backend/services/node_modules/sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import {
  cancelUpload,
  completeUpload,
  createUpload,
  getUploadStatus,
  markObjectsForPurge,
  processUploadedObject,
  provisionTeacher,
  purgeMarkedObjects,
  reconcileWorkspaceBytes,
  registerPurposeGuard,
  restoreObjects,
  serveTeacherObject,
  signUploadParts,
  teacherTransaction,
  trashObjects,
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
import { buildDocx } from "../support/m04-zip";

/*
 * Pipeline lưu trữ M04 (M04-02) trên RustFS local: dự trữ quota, URL ký,
 * hoàn tất, xác minh không máy quét, phục vụ Range, thùng rác/xóa, đối soát.
 * AT-019 (đuôi giả, quota song song), AT-020 (header an toàn). Dữ liệu tạm
 * chứa `suffix`, tự dọn cả DB lẫn object.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
const phone = () =>
  `+847${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`;

type Teacher = { userId: string; workspaceId: string };
let a: Teacher;
const actorOf = (t: Teacher) => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});

async function teacher(name: string): Promise<Teacher> {
  const adminId = await fixtureAdmin(suffix);
  return provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: ids.email(name),
      phoneE164: phone(),
      workspaceName: `M04S ${name} ${suffix}`,
      workspaceSlug: `st-${name}-${suffix}`,
    },
  );
}

async function rejects(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    return error as { code?: string; details?: Record<string, unknown> };
  }
  throw new Error("expected rejection");
}

const usage = (workspaceId: string) =>
  owner.workspaceUsage.findUniqueOrThrow({ where: { workspaceId } });

/** Xin phiếu → PUT (một phần hoặc multipart) → hoàn tất → xác minh. */
async function upload(
  t: Teacher,
  name: string,
  body: Buffer,
  mime: string,
  options: { declaredBytes?: number; process?: boolean } = {},
) {
  const actor = actorOf(t);
  const ticket = await createUpload(actor, {
    purpose: "DOCUMENT_FILE",
    name,
    bytes: options.declaredBytes ?? body.length,
    declaredMime: mime,
    context: {},
  });
  let parts: Array<{ partNumber: number; etag: string }> | undefined;
  if (ticket.mode === "SINGLE") {
    const put = await fetch(ticket.url!, {
      method: "PUT",
      headers: { "content-type": mime },
      body: new Uint8Array(body),
    });
    if (!put.ok && options.declaredBytes === undefined)
      throw new Error(`PUT ${put.status}`);
  } else {
    parts = [];
    const size = ticket.partBytes!;
    for (const part of ticket.parts!) {
      const slice = body.subarray(
        (part.partNumber - 1) * size,
        part.partNumber * size,
      );
      const put = await fetch(part.url, {
        method: "PUT",
        body: new Uint8Array(slice),
      });
      expect(put.ok).toBe(true);
      parts.push({
        partNumber: part.partNumber,
        etag: put.headers.get("etag")!,
      });
    }
  }
  const completed = await completeUpload(actor, ticket.uploadId, { parts });
  if (options.process === false) return { ticket, completed, result: null };
  const result = await processUploadedObject({
    assetId: ticket.uploadId,
    workspaceId: t.workspaceId,
    requestId: ids.requestId,
  });
  return { ticket, completed, result };
}

function pdf(bytes = 2048) {
  const head = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n");
  const tail = Buffer.from("\ntrailer<<>>\n%%EOF\n");
  return Buffer.concat([
    head,
    Buffer.alloc(Math.max(0, bytes - head.length - tail.length), 0x20),
    tail,
  ]);
}

async function readAll(body: NodeJS.ReadableStream) {
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

async function objectKeys(workspaceId: string) {
  const page = await m04Storage.send(
    new ListObjectsV2Command({
      Bucket: m04Bucket(),
      Prefix: `ws/${workspaceId}/`,
    }),
  );
  return (page.Contents ?? []).map((item) => item.Key!);
}

beforeAll(async () => {
  // Kho tài liệu (feat/m04-library) sẽ đăng ký guard thật cho DOCUMENT_FILE.
  registerPurposeGuard("DOCUMENT_FILE", async () => undefined);
  a = await teacher("a");
});

afterAll(async () => {
  if (a)
    for (const key of await objectKeys(a.workspaceId))
      await m04Storage.send(
        new DeleteObjectCommand({ Bucket: m04Bucket(), Key: key }),
      );
  await cleanupFixtures(suffix);
});

describe("M04 lưu trữ — tải lên và xác minh", () => {
  it("PDF một phần: READY, chốt quota, chuyển sang key r/ và xóa bản o/", async () => {
    const before = await usage(a.workspaceId);
    const body = pdf(4096);
    const { ticket, completed, result } = await upload(
      a,
      "Bài 1.pdf",
      body,
      "application/pdf",
    );
    expect(ticket.mode).toBe("SINGLE");
    expect(completed.status).toBe("PROCESSING");
    expect(result).toEqual({ status: "READY", assetId: ticket.uploadId });

    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: ticket.uploadId },
    });
    expect(asset.status).toBe("READY");
    expect(asset.detectedMime).toBe("application/pdf");
    expect(asset.bytes).toBe(BigInt(body.length));
    expect(asset.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(asset.scanResult).toBe("SKIPPED_SCAN_DISABLED");
    expect(asset.derivedObjectKey).toBe(`ws/${a.workspaceId}/r/${asset.id}`);
    const keys = await objectKeys(a.workspaceId);
    expect(keys).toContain(asset.derivedObjectKey);
    expect(keys).not.toContain(asset.objectKey);

    const after = await usage(a.workspaceId);
    expect(after.readyBytes - before.readyBytes).toBe(BigInt(body.length));
    expect(after.documentBytes - before.documentBytes).toBe(
      BigInt(body.length),
    );
    expect(after.reservedBytes).toBe(before.reservedBytes);
    const reservation = await owner.uploadReservation.findUniqueOrThrow({
      where: { assetId: asset.id },
    });
    expect(reservation.status).toBe("SETTLED");

    // Xác minh lại không đổi gì (claim nguyên tử).
    expect(
      await processUploadedObject({
        assetId: asset.id,
        workspaceId: a.workspaceId,
        requestId: ids.requestId,
      }),
    ).toEqual({ status: "SKIPPED" });
    expect(await getUploadStatus(actorOf(a), asset.id)).toMatchObject({
      status: "READY",
      bytes: body.length,
    });
  });

  it("AT-019: tệp chạy được đổi đuôi .pdf bị từ chối TYPE_MISMATCH, trả dự trữ", async () => {
    const before = await usage(a.workspaceId);
    const exe = Buffer.concat([
      Buffer.from("MZ\x90\x00"),
      Buffer.alloc(1020, 0),
    ]);
    const { ticket, result } = await upload(
      a,
      "giai-bai.pdf",
      exe,
      "application/pdf",
    );
    expect(result).toMatchObject({ status: "REJECTED", code: "TYPE_MISMATCH" });
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: ticket.uploadId },
    });
    expect(asset.status).toBe("REJECTED");
    expect(asset.rejectionCode).toBe("TYPE_MISMATCH");
    const after = await usage(a.workspaceId);
    expect(after.readyBytes).toBe(before.readyBytes);
    expect(after.reservedBytes).toBe(before.reservedBytes);
    expect(await objectKeys(a.workspaceId)).not.toContain(asset.objectKey);
    const outbox = await owner.outboxEvent.findFirst({
      where: { dedupeKey: `m04.object.rejected:${asset.id}` },
    });
    expect(outbox?.payload).toMatchObject({
      code: "TYPE_MISMATCH",
      uploaderId: a.userId,
    });
  });

  it("chặn đuôi nguy hiểm ngay khi xin phiếu", async () => {
    const error = await rejects(() =>
      createUpload(actorOf(a), {
        purpose: "DOCUMENT_FILE",
        name: "macro.docm",
        bytes: 100,
        declaredMime: "application/octet-stream",
      }),
    );
    expect(error.code).toBe("FILE_TYPE_BLOCKED");
  });

  it("DOCX hợp lệ READY; DOCX có macro bị MACRO_NOT_ALLOWED", async () => {
    const mime =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const ok = await upload(a, "giao-an.docx", buildDocx(), mime);
    expect(ok.result?.status).toBe("READY");
    const macro = await upload(
      a,
      "macro.docx",
      buildDocx({ macro: true }),
      mime,
    );
    expect(macro.result).toMatchObject({
      status: "REJECTED",
      code: "MACRO_NOT_ALLOWED",
    });
  });

  it("ảnh: bỏ EXIF, giữ định dạng, tạo ảnh thu nhỏ WebP tính quota", async () => {
    const jpeg = await sharp({
      create: { width: 1200, height: 800, channels: 3, background: "#3366cc" },
    })
      .withMetadata({
        orientation: 6,
        exif: { IFD0: { Copyright: "GPS bí mật" } },
      })
      .jpeg()
      .toBuffer();
    expect((await sharp(jpeg).metadata()).exif).toBeDefined();
    const before = await usage(a.workspaceId);
    const { ticket, result } = await upload(
      a,
      "anh-lop.jpg",
      jpeg,
      "image/jpeg",
    );
    expect(result?.status).toBe("READY");
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: ticket.uploadId },
    });
    expect(asset.detectedMime).toBe("image/jpeg");
    // Xoay theo EXIF (orientation 6 → dọc).
    expect([asset.width, asset.height]).toEqual([800, 1200]);
    const stored = await readAll(
      (
        await serveTeacherObject(actorOf(a), asset.id, {
          mode: "inline",
          range: null,
        })
      ).body as NodeJS.ReadableStream,
    );
    const meta = await sharp(stored).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();

    const thumb = await owner.mediaAsset.findFirstOrThrow({
      where: { parentAssetId: asset.id },
    });
    expect(thumb).toMatchObject({
      purpose: "DOCUMENT_THUMB",
      status: "READY",
      detectedMime: "image/webp",
    });
    const after = await usage(a.workspaceId);
    expect(after.documentBytes - before.documentBytes).toBe(
      (asset.bytes ?? 0n) + (thumb.bytes ?? 0n),
    );
  });

  it("byte thật khác byte khai báo → UPLOAD_MISMATCH, REJECTED, trả dự trữ", async () => {
    const before = await usage(a.workspaceId);
    const body = pdf(1000);
    const actor = actorOf(a);
    const ticket = await createUpload(actor, {
      purpose: "DOCUMENT_FILE",
      name: "thieu.pdf",
      bytes: 2000,
      declaredMime: "application/pdf",
    });
    // URL ký cố định Content-Length: kho từ chối PUT sai độ dài.
    const put = await fetch(ticket.url!, {
      method: "PUT",
      headers: { "content-type": "application/pdf" },
      body: new Uint8Array(body),
    });
    expect(put.ok).toBe(false);
    const error = await rejects(() =>
      completeUpload(actor, ticket.uploadId, {}),
    );
    expect(error.code).toBe("UPLOAD_MISMATCH");
    expect(
      (await usage(a.workspaceId)).reservedBytes - before.reservedBytes,
    ).toBe(2000n);
    await cancelUpload(actor, ticket.uploadId);
    expect((await usage(a.workspaceId)).reservedBytes).toBe(
      before.reservedBytes,
    );
    expect(
      (
        await owner.mediaAsset.findUniqueOrThrow({
          where: { id: ticket.uploadId },
        })
      ).status,
    ).toBe("DELETED");
  });

  it("multipart 10 MB/phần: xin thêm URL, hoàn tất, READY", async () => {
    const body = pdf(21_000_000);
    const actor = actorOf(a);
    const ticket = await createUpload(actor, {
      purpose: "DOCUMENT_FILE",
      name: "sach.pdf",
      bytes: body.length,
      declaredMime: "application/pdf",
    });
    expect(ticket).toMatchObject({
      mode: "MULTIPART",
      partCount: 3,
      partBytes: 10_000_000,
    });
    const extra = await signUploadParts(actor, ticket.uploadId, {
      partNumbers: [3],
    });
    expect(extra.parts).toHaveLength(1);
    expect(
      await rejects(() =>
        signUploadParts(actor, ticket.uploadId, { partNumbers: [4] }),
      ),
    ).toMatchObject({ code: "UPLOAD_MISMATCH" });
    const parts: Array<{ partNumber: number; etag: string }> = [];
    for (const part of ticket.parts!) {
      const slice = body.subarray(
        (part.partNumber - 1) * 10_000_000,
        part.partNumber * 10_000_000,
      );
      const put = await fetch(part.url, {
        method: "PUT",
        body: new Uint8Array(slice),
      });
      expect(put.ok).toBe(true);
      parts.push({
        partNumber: part.partNumber,
        etag: put.headers.get("etag")!,
      });
    }
    // Thiếu phần → không hoàn tất.
    expect(
      await rejects(() =>
        completeUpload(actor, ticket.uploadId, { parts: parts.slice(0, 2) }),
      ),
    ).toMatchObject({ code: "UPLOAD_MISMATCH" });
    const completed = await completeUpload(actor, ticket.uploadId, { parts });
    expect(completed.status).toBe("PROCESSING");
    // Gọi lại idempotent.
    expect(
      (await completeUpload(actor, ticket.uploadId, { parts })).status,
    ).toBe("PROCESSING");
    expect(
      await processUploadedObject({
        assetId: ticket.uploadId,
        workspaceId: a.workspaceId,
        requestId: ids.requestId,
      }),
    ).toMatchObject({ status: "READY" });

    // > 20 MB tải xuống: chuyển hướng URL ký, không stream qua máy chủ.
    const served = await serveTeacherObject(actor, ticket.uploadId, {
      mode: "attachment",
      range: null,
    });
    expect(served.kind).toBe("redirect");
  });
});

describe("M04 lưu trữ — quota (AT-019)", () => {
  it("hai lượt tải song song sát quota: chỉ một lượt qua", async () => {
    const b = await teacher("b");
    const current = await usage(b.workspaceId);
    const room = 3000n;
    await owner.workspaceLimit.update({
      where: { workspaceId: b.workspaceId },
      data: { storageBytes: current.readyBytes + current.reservedBytes + room },
    });
    const ask = () =>
      createUpload(actorOf(b), {
        purpose: "DOCUMENT_FILE",
        name: "de.pdf",
        bytes: 2000,
        declaredMime: "application/pdf",
      });
    const results = await Promise.allSettled([ask(), ask()]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter(
      (r) => r.status === "rejected",
    ) as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect(failed[0]!.reason).toMatchObject({ code: "QUOTA_EXCEEDED" });
    expect(failed[0]!.reason.details).toMatchObject({ requestedBytes: 2000 });
    expect(
      (await usage(b.workspaceId)).reservedBytes - current.reservedBytes,
    ).toBe(2000n);
    await cancelUpload(
      actorOf(b),
      (ok[0] as PromiseFulfilledResult<{ uploadId: string }>).value.uploadId,
    );
  });

  it("vượt 80% sau khi READY → outbox cảnh báo ngưỡng, mỗi ngày một lần", async () => {
    const c = await teacher("c");
    await owner.workspaceLimit.update({
      where: { workspaceId: c.workspaceId },
      data: { storageBytes: 5000n },
    });
    await upload(c, "lon.pdf", pdf(4200), "application/pdf");
    const events = await owner.outboxEvent.findMany({
      where: {
        type: "m04.quota.threshold",
        dedupeKey: { contains: c.workspaceId },
      },
    });
    expect(
      events.map((event) => (event.payload as { threshold: number }).threshold),
    ).toEqual([80]);
  });
});

describe("M04 lưu trữ — phục vụ (AT-020)", () => {
  it("Range 206, header an toàn, Office inline nhưng trình duyệt không tự mở", async () => {
    const actor = actorOf(a);
    const { ticket } = await upload(
      a,
      "Đề thi 中文.pdf",
      pdf(3000),
      "application/pdf",
    );
    const ranged = await serveTeacherObject(actor, ticket.uploadId, {
      mode: "inline",
      range: "bytes=0-4",
    });
    expect(ranged.kind).toBe("stream");
    if (ranged.kind !== "stream") return;
    expect(ranged.status).toBe(206);
    expect(ranged.headers["Content-Range"]).toBe("bytes 0-4/3000");
    expect((await readAll(ranged.body)).toString()).toBe("%PDF-");
    expect(ranged.headers).toMatchObject({
      "Content-Type": "application/pdf",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    });
    expect(ranged.headers["Content-Disposition"]).toMatch(
      /^inline; .*filename\*=UTF-8''/,
    );

    const outOfRange = await serveTeacherObject(actor, ticket.uploadId, {
      mode: "inline",
      range: "bytes=99999-",
    });
    expect(outOfRange).toMatchObject({ kind: "empty", status: 416 });

    const docx = await upload(
      a,
      "bang.docx",
      buildDocx(),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    const office = await serveTeacherObject(actor, docx.ticket.uploadId, {
      mode: "inline",
      range: null,
    });
    // ADR 0007 (bổ sung 10/12/2026): Office phục vụ `inline` để giao diện tự
    // đọc và vẽ lại; MIME Office + `CSP: sandbox` + `nosniff` giữ trình duyệt
    // không tự hiển thị hay chạy nội dung tệp.
    expect(office.kind).toBe("stream");
    if (office.kind === "stream") {
      expect(office.headers["Content-Disposition"]).toMatch(/^inline;/);
      expect(office.headers["Content-Type"]).toBe(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
      expect(office.headers["X-Content-Type-Options"]).toBe("nosniff");
      expect(office.headers["Content-Security-Policy"]).toMatch(/^sandbox;/);
      office.body.destroy();
    }
  });

  it("đối tượng chưa READY hoặc của workspace khác: không phục vụ", async () => {
    const pending = await upload(a, "cho.pdf", pdf(1500), "application/pdf", {
      process: false,
    });
    expect(
      await rejects(() =>
        serveTeacherObject(actorOf(a), pending.ticket.uploadId, {
          mode: "inline",
          range: null,
        }),
      ),
    ).toMatchObject({ code: "OBJECT_NOT_READY" });
    const other = await teacher("d");
    expect(
      await rejects(() =>
        serveTeacherObject(actorOf(other), pending.ticket.uploadId, {
          mode: "inline",
          range: null,
        }),
      ),
    ).toMatchObject({ code: "FILE_NOT_FOUND" });
  });
});

describe("M04 lưu trữ — vòng đời và đối soát (thiết kế 8.6, 8.7)", () => {
  it("thùng rác → khôi phục → xóa hai pha trừ byte và xóa object", async () => {
    const actor = actorOf(a);
    const jpeg = await sharp({
      create: { width: 600, height: 400, channels: 3, background: "#cc3366" },
    })
      .png()
      .toBuffer();
    const { ticket } = await upload(a, "so-do.png", jpeg, "image/png");
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: ticket.uploadId },
    });
    const thumb = await owner.mediaAsset.findFirstOrThrow({
      where: { parentAssetId: asset.id },
    });
    const total = (asset.bytes ?? 0n) + (thumb.bytes ?? 0n);

    await teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      trashObjects(tx, workspaceId, [asset.id]),
    );
    expect(
      (
        await owner.mediaAsset.findMany({
          where: { id: { in: [asset.id, thumb.id] } },
        })
      ).map((row) => row.status),
    ).toEqual(["TRASHED", "TRASHED"]);
    await teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      restoreObjects(tx, workspaceId, [asset.id]),
    );
    expect(
      (await owner.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } }))
        .status,
    ).toBe("READY");

    // Chỉ đối tượng ở thùng rác mới đánh dấu xóa được.
    expect(
      await teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
        markObjectsForPurge(tx, workspaceId, [asset.id]),
      ),
    ).toBe(0);
    await teacherTransaction(
      actor,
      { write: true },
      async ({ tx, workspaceId }) => {
        await trashObjects(tx, workspaceId, [asset.id]);
        await markObjectsForPurge(tx, workspaceId, [asset.id]);
      },
    );
    const before = await usage(a.workspaceId);
    expect(await purgeMarkedObjects(a.workspaceId, ids.requestId)).toBe(2);
    const after = await usage(a.workspaceId);
    expect(before.readyBytes - after.readyBytes).toBe(total);
    expect(before.documentBytes - after.documentBytes).toBe(total);
    const keys = await objectKeys(a.workspaceId);
    expect(keys).not.toContain(asset.derivedObjectKey);
    expect(keys).not.toContain(thumb.objectKey);
    // Chạy lại không trừ lần hai.
    expect(await purgeMarkedObjects(a.workspaceId, ids.requestId)).toBe(0);
  });

  it("đối soát sửa bộ đếm lệch và ghi audit", async () => {
    const truth = await usage(a.workspaceId);
    await reconcileWorkspaceBytes(a.workspaceId, ids.requestId);
    const clean = await usage(a.workspaceId);
    await owner.workspaceUsage.update({
      where: { workspaceId: a.workspaceId },
      data: { readyBytes: clean.readyBytes + 12345n, reservedBytes: 999n },
    });
    expect(await reconcileWorkspaceBytes(a.workspaceId, ids.requestId)).toEqual(
      {
        changed: true,
      },
    );
    const fixed = await usage(a.workspaceId);
    expect(fixed.readyBytes).toBe(clean.readyBytes);
    expect(fixed.reservedBytes).toBe(clean.reservedBytes);
    expect(fixed.reconciledAt).not.toBeNull();
    expect(truth.documentBytes).toBe(fixed.documentBytes);
    const audit = await owner.auditEvent.findFirst({
      where: { workspaceId: a.workspaceId, action: "storage.usage.reconciled" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit?.before).toMatchObject({ reservedBytes: 999 });
  });
});
