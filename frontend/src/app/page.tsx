import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getM01Actor } from "@qllh/backend/m01";
import { portalPathForRole } from "@/features/portals/paths";

/** Vào cổng theo vai trò; khách đi tới trang đăng nhập chung. */
export default async function HomePage() {
  const actor = await getM01Actor(await headers()).catch(() => null);
  redirect(actor ? portalPathForRole(actor.role) : "/login");
}
