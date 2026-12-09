import { getTranslations } from "next-intl/server";
import {
  PublicCard,
  PublicShell,
} from "@/features/m02/admissions/public/public-shell";
import { TokenAction } from "@/features/m02/admissions/public/token-action";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m02AdmissionsVerifyTitle");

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
