import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getM01Actor } from "@qllh/backend/m01";
import { portalForRole } from "@/features/portals/paths";
import { portalHref } from "@/features/portals/server-paths";

export default async function AccountPage() {
  const actor = await getM01Actor(await headers()).catch(() => null);
  redirect(actor ? portalHref(portalForRole(actor.role)) : "/login");
}
