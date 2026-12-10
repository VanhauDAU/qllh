import { getTranslations } from "next-intl/server";
import { M01_LIMITS } from "@qllh/domain/client";
import { notFound } from "next/navigation";
import { Blocks, Gauge, Link2, Palette, Store } from "lucide-react";
import { GoogleMeetCard } from "@/features/integrations/google-meet-card";
import { formatBytes, formatDate, formatPercent, toNumber } from "@/lib/format";
import { DataPanel } from "../shared/data-panel";
import { PageHeader } from "../shared/page-header";
import { StatusBadge } from "../shared/status-badge";
import { UsageMeter } from "../shared/usage-meter";
import { pickTab, SectionTabs } from "../shared/section-tabs";
import { getViewer, getViewerWorkspace } from "../shared/viewer";
import { ThemePicker } from "./theme-picker";
import {
  WorkspaceClosureAction,
  WorkspaceProfileForm,
  WorkspaceSlugForm,
} from "./workspace-forms";

const DAY = 86_400_000;

/** WS-001→024 phía giáo viên: hồ sơ, đường dẫn, hạn mức và vòng đời workspace. */
export async function WorkspaceScreen({ tab }: { tab?: string }) {
  const t = await getTranslations();
  const { locale, timeZone } = await getViewer();
  const workspace = await getViewerWorkspace();
  if (!workspace) notFound();
  const tabs = [
    { id: "overview", label: t("workspaceTabOverview"), icon: Gauge },
    { id: "brand", label: t("workspaceTabBrand"), icon: Store },
    { id: "appearance", label: t("workspaceTabAppearance"), icon: Palette },
    { id: "link", label: t("workspaceTabLink"), icon: Link2 },
    {
      id: "integrations",
      label: t("workspaceTabIntegrations"),
      icon: Blocks,
    },
  ] as const;
  const active = pickTab(tabs, tab);
  const used =
    toNumber(workspace.usage?.readyBytes) +
    toNumber(workspace.usage?.reservedBytes);
  const quota = toNumber(workspace.limits?.storageBytes);
  const ratio = quota ? used / quota : 0;
  const nextSlugChange = workspace.slugChangedAt
    ? new Date(
        workspace.slugChangedAt.getTime() +
          M01_LIMITS.slugChangeCooldownDays * DAY,
      )
    : null;
  const limits = workspace.limits
    ? [
        {
          label: t("limitCourses"),
          used: workspace.usage?.courseCount ?? 0,
          max: workspace.limits.courseLimit,
        },
        {
          label: t("limitClasses"),
          used: workspace.usage?.classCount ?? 0,
          max: workspace.limits.classLimit,
        },
        {
          label: t("limitActiveStudents"),
          used: workspace.usage?.studentCount ?? 0,
          max: workspace.limits.activeStudentLimit,
        },
      ]
    : [];
  const closurePending = workspace.status === "CLOSURE_PENDING";
  return (
    <>
      <PageHeader
        title={t("navWorkspace")}
        description={t("workspaceTeacherDescription")}
        actions={<StatusBadge status={workspace.status} />}
      />
      <SectionTabs tabs={tabs} active={active} label={t("navWorkspace")} />
      {active === "overview" ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="col-span-2 rounded-xl border bg-card p-4 shadow-xs">
            <p className="text-sm text-muted-foreground">
              {t("dashboardStorage")}
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {formatBytes(used, locale)}
              <span className="text-base font-normal text-muted-foreground">
                {" "}
                / {formatBytes(quota, locale)}
              </span>
            </p>
            <UsageMeter
              className="mt-3"
              ratio={ratio}
              label={t("dashboardStorage")}
              detail={
                ratio >= 1
                  ? t("quotaFull")
                  : ratio >= 0.8
                    ? t("quotaWarning", {
                        percent: formatPercent(ratio, locale),
                      })
                    : formatPercent(ratio, locale)
              }
            />
          </div>
          {limits.map((item) => (
            <div
              key={item.label}
              className="rounded-xl border bg-card p-4 shadow-xs"
            >
              <p className="text-sm text-muted-foreground">{item.label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {item.used}
                <span className="text-base font-normal text-muted-foreground">
                  {" "}
                  / {item.max}
                </span>
              </p>
            </div>
          ))}
        </div>
      ) : null}
      {active === "brand" ? (
        <DataPanel
          className="max-w-4xl"
          title={t("workspaceProfileTitle")}
          description={t("workspaceProfileHint")}
        >
          <WorkspaceProfileForm
            workspace={{
              id: workspace.id,
              name: workspace.name,
              shortDescription: workspace.profile?.shortDescription ?? "",
              introduction: workspace.profile?.introduction ?? "",
              contactEmail: workspace.profile?.contactEmail ?? "",
              contactPhone: workspace.profile?.contactPhone ?? "",
              address: workspace.profile?.address ?? "",
              socialLinks: Array.isArray(workspace.profile?.socialLinks)
                ? (workspace.profile.socialLinks as string[])
                : [],
            }}
          />
        </DataPanel>
      ) : null}
      {active === "appearance" ? (
        <DataPanel title={t("themeTitle")} description={t("themeDescription")}>
          <ThemePicker
            workspaceId={workspace.id}
            brandColor={workspace.profile?.brandColor ?? null}
          />
        </DataPanel>
      ) : null}
      {active === "integrations" ? <GoogleMeetCard /> : null}
      {active === "link" ? (
        <div className="grid max-w-3xl gap-4">
          <DataPanel
            title={t("workspaceSlug")}
            description={t("workspaceSlugRule")}
          >
            <WorkspaceSlugForm
              workspaceId={workspace.id}
              slug={workspace.slug}
              nextChangeLabel={
                nextSlugChange && nextSlugChange > new Date()
                  ? formatDate(nextSlugChange, locale, timeZone)
                  : null
              }
            />
          </DataPanel>
          {workspace.status === "ACTIVE" || closurePending ? (
            <DataPanel
              title={t("workspaceClosureTitle")}
              description={
                closurePending && workspace.closureEffectiveAt
                  ? t("workspaceClosesOn", {
                      date: formatDate(
                        workspace.closureEffectiveAt,
                        locale,
                        timeZone,
                      ),
                    })
                  : t("workspaceClosureHint")
              }
            >
              <div className="p-4">
                <WorkspaceClosureAction
                  workspaceId={workspace.id}
                  pendingClosure={closurePending}
                />
              </div>
            </DataPanel>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
