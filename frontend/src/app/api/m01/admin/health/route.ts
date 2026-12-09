import { db } from "@qllh/database";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import {
  isScannerDeployed,
  mailer,
  queue,
  scannerReady,
  storageReady,
} from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    await getAdminActor(request.headers);
    // Triển khai không có máy quét (VIRUS_SCANNER=none) thì không kiểm tra
    // ClamAV và báo "not_deployed" thay vì lỗi.
    const scannerDeployed = isScannerDeployed();
    const probes = {
      postgresql: db.$queryRaw`SELECT 1`,
      storage: storageReady(),
      ...(scannerDeployed ? { scanner: scannerReady() } : {}),
      smtp: mailer.verify(),
      queue: queue().then((boss) => boss.getQueue("email")),
    };
    const names = Object.keys(probes);
    const checks = await Promise.allSettled(Object.values(probes));
    const data: Record<string, string> = Object.fromEntries(
      checks.map((result, index) => [
        names[index],
        result.status === "fulfilled" ? "ready" : "unavailable",
      ]),
    );
    if (!scannerDeployed) data.scanner = "not_deployed";
    return jsonResponse(
      { data },
      {
        status: checks.every((item) => item.status === "fulfilled") ? 200 : 503,
      },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
