import { S3Client } from "@aws-sdk/client-s3";

/**
 * Client chỉ dùng để ký URL cho trình duyệt (quy tắc lưu trữ V1: tải thẳng
 * lên kho private bằng signed URL ngắn hạn). Chữ ký SigV4 gắn với host, nên
 * URL phải được ký bằng địa chỉ mà trình duyệt mở được:
 * - R2 Standard (triển khai): bỏ trống `S3_PUBLIC_ENDPOINT`, dùng `S3_ENDPOINT`.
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

export const presignStorage = new S3Client({
  endpoint: storagePublicEndpoint(),
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? "",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "",
  },
});
