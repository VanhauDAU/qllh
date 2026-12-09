import { db } from "@qllh/database";
import { isVirusScanEnabled, scannerReady, storageReady } from "@qllh/services";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    await storageReady();
    // Quét tắt (công tắc Admin hoặc VIRUS_SCANNER=none) thì không đòi ClamAV.
    if (await isVirusScanEnabled()) await scannerReady();
    return Response.json({ status: "ready" });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
