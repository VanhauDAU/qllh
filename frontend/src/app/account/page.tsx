import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getM01Actor } from "@qllh/backend/m01";
import { portalPathForRole, portalPaths } from "@/features/portals/paths";

export default async function AccountPage() {
  const actor = await getM01Actor(await headers()).catch(() => null);
  redirect(actor ? portalPathForRole(actor.role) : portalPaths.student);
}
