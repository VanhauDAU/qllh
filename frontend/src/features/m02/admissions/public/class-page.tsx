import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getOptionalSessionUser, requestId } from "@qllh/backend/m02";
import { DomainError } from "@qllh/domain";
import { getPublicClass } from "@qllh/services";
import { formatDate } from "@/lib/format";
import { feeText } from "../admission-badge";
import { ApplicationForm } from "./application-form";
import { PublicCard, PublicShell } from "./public-shell";

/**
 * Một request chỉ đọc lớp công khai một lần, dù cả `generateMetadata` (tiêu đề
 * tab) và trang đều cần.
 */
export const loadPublicClass = cache(async (slug: string, classCode: string) =>
  getPublicClass(slug, classCode, requestId(await headers())),
);

/** M02-04 (ADMISSION-008→013): trang tuyển sinh công khai của một lớp. */
export async function PublicClassPage({
  slug,
  classCode,
}: {
  slug: string;
  classCode: string;
}) {
  const requestHeaders = await headers();
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const view = await loadPublicClass(slug, classCode).catch((error) => {
    if (error instanceof DomainError && error.code === "CLASS_NOT_FOUND")
      notFound();
    throw error;
  });
  const viewer = await getOptionalSessionUser(requestHeaders);
  const student =
    viewer?.role === "STUDENT"
      ? { name: viewer.name, email: viewer.email }
      : null;
  const facts = [
    [t("m02AdmissionsCourse"), view.courseName],
    [
      t("m02AdmissionsMode"),
      t(view.mode === "ONLINE" ? "m02ModeOnline" : "m02ModeInPerson"),
    ],
    [
      t("m02AdmissionsExpectedStart"),
      view.expectedStart
        ? formatDate(view.expectedStart, locale, view.timezone)
        : null,
    ],
    [
      t("m02AdmissionsFee"),
      view.fee !== null
        ? feeText(t, locale, view.fee, view.feeUnit, view.feePackageSessions)
        : null,
    ],
    [
      t("m02AdmissionsSeats"),
      view.seats.display === "EXACT"
        ? view.seats.available > 0
          ? t("m02SeatsLeft", { count: view.seats.available })
          : t("m02SeatsFull")
        : view.seats.available === 0
          ? t("m02SeatsFull")
          : t("m02SeatsAvailable"),
    ],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  return (
    <PublicShell>
      <div className="grid gap-5">
        <PublicCard title={view.className} description={view.workspaceName}>
          {view.description ? (
            <p className="mb-4 text-sm whitespace-pre-line">
              {view.description}
            </p>
          ) : null}
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </PublicCard>
        <PublicCard
          title={t("m02AdmissionsApplyTitle")}
          description={
            view.acceptingApplications
              ? view.seats.available === 0
                ? t("m02AdmissionsApplyWaitlistHint")
                : t("m02AdmissionsApplyHint")
              : undefined
          }
        >
          {view.acceptingApplications && view.form ? (
            <ApplicationForm
              slug={slug}
              classCode={view.classCode}
              formVersionId={view.form.id}
              config={view.form.config}
              student={student}
            />
          ) : (
            <p className="text-sm text-muted-foreground" role="status">
              {view.waitlistFull
                ? t("err_WAITLIST_FULL")
                : t(`m02AdmissionsEffective_${view.admission}`)}
            </p>
          )}
        </PublicCard>
      </div>
    </PublicShell>
  );
}
