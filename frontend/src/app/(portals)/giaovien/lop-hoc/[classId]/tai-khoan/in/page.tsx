import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { KeyRound, LogIn, Mail } from "lucide-react";
import { listClassCredentials } from "@qllh/services";
import { Brand } from "@/components/brand";
import { PrintActions } from "@/features/m02/accounts/print-actions";
import { TempPassword } from "@/features/m02/accounts/shared";
import "@/features/m02/accounts/account-cards-print.css";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { getViewer } from "@/features/portals/shared/viewer";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m02AccountsPrintPageTitle");

/**
 * Phiếu tài khoản để in hoặc chụp gửi từng học viên (ADR 0009). Chỉ hiện mật
 * khẩu tạm còn hiệu lực; ngoài khung cổng để bản in gọn.
 */
export default async function AccountCardsPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;
  return (
    <PortalGuard portal="teacher">
      <AccountCards classId={classId} />
    </PortalGuard>
  );
}

async function AccountCards({ classId }: { classId: string }) {
  const { actor, timeZone } = await getViewer();
  const data = await listClassCredentials(actor, classId).catch(() => null);
  if (!data) notFound();
  const [t, format, requestHeaders] = await Promise.all([
    getTranslations(),
    getFormatter(),
    headers(),
  ]);
  const host =
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const proto = requestHeaders.get("x-forwarded-proto") ?? "http";
  const loginUrl = `${process.env.BETTER_AUTH_URL ?? `${proto}://${host}`}/login`;
  const cards = data.rows.filter(
    (row): row is typeof row & { password: string } => Boolean(row.password),
  );

  return (
    <main
      data-account-cards
      className="mx-auto grid max-w-5xl gap-6 p-4 sm:p-8 print:max-w-none print:p-0"
    >
      <header className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div className="grid gap-1">
          <p className="text-sm text-muted-foreground">
            {data.classCode} · {data.className}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("m02AccountsPrintHeading")}
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            {t("m02AccountsPrintIntro")}
          </p>
        </div>
        <PrintActions
          backHref={`/giaovien/lop-hoc/${encodeURIComponent(classId)}?tab=hoc-vien`}
        />
      </header>

      {cards.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">
          {t("m02AccountsPrintEmpty")}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 print:grid-cols-2 print:gap-0">
          {cards.map((row) => (
            <li
              key={row.userId}
              className="grid break-inside-avoid gap-3 rounded-2xl border-2 border-dashed bg-card p-5 text-card-foreground print:rounded-none print:border print:p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <Brand label={t("brand")} />
                <span className="truncate text-xs text-muted-foreground">
                  {data.className}
                </span>
              </div>
              <div>
                <p className="text-lg font-semibold">{row.name}</p>
                {row.studentCode ? (
                  <p className="font-mono text-xs text-muted-foreground">
                    {row.studentCode}
                  </p>
                ) : null}
              </div>
              <dl className="grid gap-2 text-sm">
                <div className="flex items-center gap-2">
                  <Mail aria-hidden className="size-4 shrink-0 text-primary" />
                  <dt className="sr-only">{t("m02AccountsColEmail")}</dt>
                  <dd className="break-all">{row.email}</dd>
                </div>
                <div className="flex items-center gap-2">
                  <KeyRound
                    aria-hidden
                    className="size-4 shrink-0 text-primary"
                  />
                  <dt className="sr-only">{t("m02AccountsColPassword")}</dt>
                  <dd>
                    <TempPassword value={row.password} />
                  </dd>
                </div>
                <div className="flex items-center gap-2">
                  <LogIn aria-hidden className="size-4 shrink-0 text-primary" />
                  <dt className="sr-only">{t("m02AccountsCardLogin")}</dt>
                  <dd className="break-all">{loginUrl}</dd>
                </div>
              </dl>
              <p className="border-t pt-2 text-xs text-muted-foreground">
                {t("m02AccountsCardNote")}{" "}
                {t("m02AccountsValidUntil", {
                  date: format.dateTime(new Date(row.expiresAt), {
                    dateStyle: "medium",
                    timeZone,
                  }),
                })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
