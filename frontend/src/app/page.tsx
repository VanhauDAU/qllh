import { redirect } from "next/navigation";
import { portalPaths } from "@/features/portals/paths";

export default function HomePage() {
  redirect(portalPaths.student);
}
