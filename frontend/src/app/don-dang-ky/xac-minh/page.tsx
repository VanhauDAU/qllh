import { getTranslations } from "next-intl/server";
import {
  PublicCard,
  PublicShell,
} from "@/features/m02/admissions/public/public-shell";
import { TokenAction } from "@/features/m02/admissions/public/token-action";

export default async function VerifyApplicationPage({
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
      <PublicCard title={t("m02AdmissionsVerifyTitle")}>
        <TokenAction token={token} kind="verify" />
      </PublicCard>
    </PublicShell>
  );
}
