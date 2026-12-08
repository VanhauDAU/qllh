import { db } from "@qllh/database";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { mailer, queue, scannerReady, storageReady } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    await getAdminActor(request.headers);
    const checks = await Promise.allSettled([
      db.$queryRaw`SELECT 1`,
      storageReady(),
      scannerReady(),
      mailer.verify(),
      queue().then((boss) => boss.getQueue("email")),
    ]);
    const names = ["postgresql", "storage", "scanner", "smtp", "queue"];
    const data = Object.fromEntries(
      checks.map((result, index) => [
        names[index],
        result.status === "fulfilled" ? "ready" : "unavailable",
      ]),
    );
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
