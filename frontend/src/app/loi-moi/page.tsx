import { getTranslations } from "next-intl/server";
import { InvitationLink } from "@/features/m02/admissions/public/invitation-link";
import {
  PublicCard,
  PublicShell,
} from "@/features/m02/admissions/public/public-shell";

export default async function InvitationLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const [t, { token = "" }] = await Promise.all([
    getTranslations(),
    searchParams,
  ]);
  return (
    <PublicShell>
      <PublicCard title={t("m02AdmissionsInvitationTitle")}>
        <InvitationLink token={token} />
      </PublicCard>
    </PublicShell>
  );
}
