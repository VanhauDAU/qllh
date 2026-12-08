import { db } from "@qllh/database";
import { scannerReady, storageReady } from "@qllh/services";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    await storageReady();
    await scannerReady();
    return Response.json({ status: "ready" });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
