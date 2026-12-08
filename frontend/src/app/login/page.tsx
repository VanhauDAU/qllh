import { redirect } from "next/navigation";
import { portalPaths } from "@/features/portals/paths";

export default async function LoginRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ portal?: string }>;
}) {
  const { portal } = await searchParams;
  if (portal === "teacher" || portal === "admin") redirect(portalPaths[portal]);
  redirect(portalPaths.student);
}
