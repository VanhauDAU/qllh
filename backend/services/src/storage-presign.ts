import {
  type GetObjectCommand,
  type PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Client S3 dùng chung cho RustFS (local/test) và R2 Standard (triển khai).
 * SDK mới mặc định thêm checksum CRC32 cho mọi request; với URL ký sẵn, giá
 * trị đó là CRC của body rỗng nên R2/S3 thật từ chối khi trình duyệt PUT tệp.
 * `WHEN_REQUIRED` chỉ tính checksum khi API bắt buộc.
 */
export function createStorageClient(endpoint: string) {
  return new S3Client({
    endpoint,
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY ?? "",
      secretAccessKey: process.env.S3_SECRET_KEY ?? "",
    },
  });
}

/**
 * Client chỉ dùng để ký URL cho trình duyệt (quy tắc lưu trữ V1: tải thẳng
 * lên kho private bằng signed URL ngắn hạn). Chữ ký SigV4 gắn với host, nên
 * URL phải được ký bằng địa chỉ mà trình duyệt mở được:
 * - R2 Standard: `S3_PUBLIC_ENDPOINT` bỏ trống hoặc bằng chính URL R2.
 * - Docker local: web/worker gọi kho qua `http://storage:9000` nhưng trình
 *   duyệt trên máy chỉ mở được `http://localhost:9000` → đặt `S3_PUBLIC_ENDPOINT`.
 * Ký URL không gửi request; đọc/ghi từ server vẫn dùng `S3_ENDPOINT`.
 */
export function storagePublicEndpoint() {
  return (
    process.env.S3_PUBLIC_ENDPOINT?.trim() ||
    process.env.S3_ENDPOINT ||
    "http://localhost:9000"
  );
}

export const presignStorage = createStorageClient(storagePublicEndpoint());

/** Ký URL ngắn hạn (quy tắc V1: 1–5 phút) bằng địa chỉ công khai của kho. */
export function signStorageUrl(
  command: GetObjectCommand | PutObjectCommand,
  expiresIn: number,
) {
  return getSignedUrl(presignStorage, command, { expiresIn });
}
