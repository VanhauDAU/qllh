import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import {
  applicantSessionFrom,
  hasApplicantSession,
  requestId,
} from "@qllh/backend/m02";
import { getCurrentApplication } from "@qllh/services";
import { AccessRequestForm } from "@/features/m02/admissions/public/access-request-form";
import { MyApplication } from "@/features/m02/admissions/public/my-application";
import {
  PublicCard,
  PublicShell,
} from "@/features/m02/admissions/public/public-shell";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m02AdmissionsMyApplicationTitle");

/** Q08: xem đơn bằng phiên khách 30 phút; chưa có phiên thì xin liên kết qua email. */
export default async function GuestApplicationPage() {
  const [t, requestHeaders] = await Promise.all([getTranslations(), headers()]);
  const application = hasApplicantSession(requestHeaders)
    ? await getCurrentApplication(
        applicantSessionFrom(requestHeaders),
        requestId(requestHeaders),
      ).catch(() => null)
    : null;
  return (
    <PublicShell>
      {application ? (
        <PublicCard title={t("m02AdmissionsMyApplicationTitle")}>
          <MyApplication
            endpoint="/api/m02/public/application"
            onSignOut
            application={{
              ...application,
              birthDate: undefined,
              customAnswers: application.customAnswers as Record<
                string,
                string
              >,
            }}
          />
        </PublicCard>
      ) : (
        <PublicCard
          title={t("m02AdmissionsMyApplicationTitle")}
          description={t("m02AdmissionsAccessHint")}
        >
          <AccessRequestForm />
        </PublicCard>
      )}
    </PublicShell>
  );
}
