import { getTranslations } from "next-intl/server";
import {
  PublicCard,
  PublicShell,
} from "@/features/m02/admissions/public/public-shell";
import { TokenAction } from "@/features/m02/admissions/public/token-action";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m02AdmissionsMyApplicationTitle");

export default async function ApplicationAccessPage({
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
      <PublicCard title={t("m02AdmissionsMyApplicationTitle")}>
        <TokenAction token={token} kind="access" />
      </PublicCard>
    </PublicShell>
  );
}
