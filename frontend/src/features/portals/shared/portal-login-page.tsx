import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/features/portals/shared/login-form";
import { getPortalLoginLabels } from "@/features/portals/shared/login-labels";
import type { PortalKey } from "@/features/portals/paths";
import { LeaveStaleShell } from "@/features/portals/layout/shell-context";

export async function PortalLoginPage({ portal }: { portal: PortalKey }) {
  const labels = await getPortalLoginLabels(portal);

  return (
    <AuthShell login>
      <LeaveStaleShell />
      <LoginForm portal={portal} labels={labels} />
    </AuthShell>
  );
}
