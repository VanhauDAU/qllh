/**
 * Lớp S3 của M04 (R2 Standard khi triển khai, RustFS local/test — ADR 0002).
 * Key: `ws/{workspaceId}/o/{assetId}` (bản tải lên chờ xác minh) và
 * `ws/{workspaceId}/r/{assetId}` (bản đã xác minh, chỉ bản này được phục vụ).
 * Không log URL ký; không trả URL ký trong JSON ngoài lệnh tải lên.
 */
import type { Readable } from "node:stream";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  createStorageClient,
  presignStorage,
  signStorageUrl,
} from "../../storage-presign";

export const m04Storage = createStorageClient(
  process.env.S3_ENDPOINT ?? "http://localhost:9000",
);
export const m04Bucket = () => process.env.S3_BUCKET ?? "qllh-private";

export const uploadKey = (workspaceId: string, assetId: string) =>
  `ws/${workspaceId}/o/${assetId}`;
export const verifiedKey = (workspaceId: string, assetId: string) =>
  `ws/${workspaceId}/r/${assetId}`;

/** Mã HTTP của lỗi S3 (undefined khi không phải lỗi HTTP). */
export function s3Status(error: unknown) {
  if (typeof error !== "object" || error === null) return undefined;
  const meta = (error as { $metadata?: { httpStatusCode?: number } }).$metadata;
  return meta?.httpStatusCode;
}

export function isNotFound(error: unknown) {
  const name = (error as { name?: string } | null)?.name;
  return s3Status(error) === 404 || name === "NotFound" || name === "NoSuchKey";
}

export function signSinglePut(input: {
  key: string;
  bytes: number;
  contentType: string;
  expiresIn: number;
}) {
  return signStorageUrl(
    new PutObjectCommand({
      Bucket: m04Bucket(),
      Key: input.key,
      ContentLength: input.bytes,
      ContentType: input.contentType,
    }),
    input.expiresIn,
  );
}

export async function createMultipart(key: string, contentType: string) {
  const result = await m04Storage.send(
    new CreateMultipartUploadCommand({
      Bucket: m04Bucket(),
      Key: key,
      ContentType: contentType,
    }),
  );
  if (!result.UploadId) throw new Error("MULTIPART_NO_UPLOAD_ID");
  return result.UploadId;
}

export function signPart(input: {
  key: string;
  multipartUploadId: string;
  partNumber: number;
  expiresIn: number;
}) {
  return getSignedUrl(
    presignStorage,
    new UploadPartCommand({
      Bucket: m04Bucket(),
      Key: input.key,
      UploadId: input.multipartUploadId,
      PartNumber: input.partNumber,
    }),
    { expiresIn: input.expiresIn },
  );
}

export async function completeMultipart(input: {
  key: string;
  multipartUploadId: string;
  parts: Array<{ partNumber: number; etag: string }>;
}) {
  await m04Storage.send(
    new CompleteMultipartUploadCommand({
      Bucket: m04Bucket(),
      Key: input.key,
      UploadId: input.multipartUploadId,
      MultipartUpload: {
        Parts: input.parts.map((part) => ({
          PartNumber: part.partNumber,
          ETag: part.etag,
        })),
      },
    }),
  );
}

/** Hủy multipart; không còn (đã hủy/đã hoàn tất) thì bỏ qua. */
export async function abortMultipart(key: string, multipartUploadId: string) {
  try {
    await m04Storage.send(
      new AbortMultipartUploadCommand({
        Bucket: m04Bucket(),
        Key: key,
        UploadId: multipartUploadId,
      }),
    );
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** Độ dài object; null khi không có. */
export async function headObject(key: string) {
  try {
    const head = await m04Storage.send(
      new HeadObjectCommand({ Bucket: m04Bucket(), Key: key }),
    );
    return { bytes: head.ContentLength ?? 0 };
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** Xóa idempotent (không có cũng coi là đã xóa). */
export async function deleteObject(key: string) {
  try {
    await m04Storage.send(
      new DeleteObjectCommand({ Bucket: m04Bucket(), Key: key }),
    );
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

export async function getObject(key: string, range?: string) {
  const result = await m04Storage.send(
    new GetObjectCommand({ Bucket: m04Bucket(), Key: key, Range: range }),
  );
  return {
    body: result.Body as Readable,
    contentLength: result.ContentLength ?? 0,
    contentRange: result.ContentRange ?? null,
  };
}

export async function putObject(
  key: string,
  body: Buffer,
  contentType: string,
) {
  await m04Storage.send(
    new PutObjectCommand({
      Bucket: m04Bucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
      ContentLength: body.length,
    }),
  );
}

/** Copy phía server (không kéo byte về máy chủ ứng dụng). */
export async function copyObject(
  from: string,
  to: string,
  contentType: string,
) {
  await m04Storage.send(
    new CopyObjectCommand({
      Bucket: m04Bucket(),
      Key: to,
      CopySource: `${m04Bucket()}/${encodeURI(from)}`,
      ContentType: contentType,
      MetadataDirective: "REPLACE",
    }),
  );
}

/** URL ký tải xuống (tệp lớn); KHÔNG log/trả trong JSON. */
export function signDownload(input: {
  key: string;
  fileName: string;
  contentType: string;
  expiresIn: number;
}) {
  return signStorageUrl(
    new GetObjectCommand({
      Bucket: m04Bucket(),
      Key: input.key,
      ResponseContentDisposition: contentDisposition(
        "attachment",
        input.fileName,
      ),
      ResponseContentType: input.contentType,
    }),
    input.expiresIn,
  );
}

/** Liệt kê key theo prefix (đối soát hằng ngày). */
export async function* listKeys(prefix: string) {
  let token: string | undefined;
  do {
    const page = await m04Storage.send(
      new ListObjectsV2Command({
        Bucket: m04Bucket(),
        Prefix: prefix,
        ContinuationToken: token,
      }),
    );
    for (const item of page.Contents ?? [])
      if (item.Key)
        yield {
          key: item.Key,
          bytes: item.Size ?? 0,
          lastModified: item.LastModified ?? null,
        };
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
}

/** `Content-Disposition` an toàn: ASCII dự phòng + `filename*` UTF-8. */
export function contentDisposition(
  kind: "inline" | "attachment",
  fileName: string,
) {
  const fallback =
    fileName
      .normalize("NFKD")
      .replace(/[^\x20-\x7e]/g, "")
      .replace(/["\\]/g, "")
      .trim() || "file";
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
