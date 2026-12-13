import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getM01Actor } from "@qllh/backend/m01";
import { portalForRole } from "@/features/portals/paths";
import { portalHref } from "@/features/portals/server-paths";

/** Vào cổng theo vai trò; khách đi tới trang đăng nhập chung. */
export default async function HomePage() {
  const actor = await getM01Actor(await headers(), {
    allowPasswordChangeRequired: true,
  }).catch(() => null);
  redirect(
    !actor
      ? "/login"
      : actor.mustChangePassword
        ? portalHref("student", "/bat-dau")
        : portalHref(portalForRole(actor.role)),
  );
}
