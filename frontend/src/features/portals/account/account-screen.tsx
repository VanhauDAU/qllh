import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import {
  Database,
  Link2,
  MonitorSmartphone,
  ShieldCheck,
  UserRound,
  Volume2,
} from "lucide-react";
import { getAuth } from "@qllh/backend/auth";
import { SoundSettingsPanel } from "@/features/sound/sound-settings";
import { listOwnSessions } from "@qllh/services";
import { formatDate, formatDateTime } from "@/lib/format";
import { DataPanel } from "../shared/data-panel";
import { PageHeader } from "../shared/page-header";
import { pickTab, SectionTabs } from "../shared/section-tabs";
import { getAvatarUrl, getViewer } from "../shared/viewer";
import { AvatarCard } from "./avatar-card";
import { PrivacyCard } from "./privacy-card";
import { ProfileForm } from "./profile-form";
import { EmailForm, LinkedAccounts, PasswordForm } from "./security-forms";
import { SessionsList } from "./sessions-list";

/** Trang Tài khoản dùng chung cho ba cổng, chia tab theo `?tab=`. */
export async function AccountScreen({ tab }: { tab?: string }) {
  const t = await getTranslations();
  const { actor, profile, locale, timeZone } = await getViewer();
  if (!profile) return null;
  const tabs = [
    { id: "profile", label: t("accountTabProfile"), icon: UserRound },
    { id: "security", label: t("accountTabSecurity"), icon: ShieldCheck },
    { id: "devices", label: t("accountTabDevices"), icon: MonitorSmartphone },
    { id: "linked", label: t("accountTabLinked"), icon: Link2 },
    { id: "sound", label: t("accountTabSound"), icon: Volume2 },
    { id: "privacy", label: t("accountTabPrivacy"), icon: Database },
  ] as const;
  const active = pickTab(tabs, tab);

  return (
    <>
      <PageHeader
        title={t("navAccount")}
        description={t("accountDescription")}
      />
      <SectionTabs tabs={tabs} active={active} label={t("navAccount")} />

      {active === "profile" ? (
        <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <DataPanel>
            <AvatarCard
              name={profile.name}
              email={profile.email}
              roleLabel={t(`role_${actor.role}`)}
              memberSince={t("accountMemberSince", {
                date: formatDate(profile.createdAt, locale, timeZone),
              })}
              imageUrl={await getAvatarUrl()}
            />
          </DataPanel>
          <ProfileForm
            profile={{
              name: profile.name,
              phoneE164: profile.phoneE164 ?? "",
              chineseName: profile.profile?.chineseName ?? "",
              birthDate:
                profile.profile?.birthDate?.toISOString().slice(0, 10) ?? "",
              bio: profile.profile?.bio ?? "",
              locale: profile.profile?.locale ?? "vi",
              timezone: profile.profile?.timezone ?? timeZone,
              theme: profile.profile?.theme ?? "SYSTEM",
            }}
          />
        </div>
      ) : null}

      {active === "security" ? (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <DataPanel
            title={t("securityPasswordTitle")}
            description={t("securityDescription")}
          >
            <PasswordForm />
          </DataPanel>
          <DataPanel
            title={t("securityEmailTitle")}
            description={t("securityEmailCurrent", { email: profile.email })}
          >
            <EmailForm />
          </DataPanel>
        </div>
      ) : null}

      {active === "devices" ? (
        <DataPanel
          className="max-w-3xl"
          title={t("accountDevices")}
          description={t("accountDevicesHint")}
        >
          <DevicesTab locale={locale} timeZone={timeZone} />
        </DataPanel>
      ) : null}

      {active === "linked" ? (
        <DataPanel
          className="max-w-3xl"
          title={t("linkedAccounts")}
          description={t("linkedAccountsHint")}
        >
          <LinkedAccounts allowGoogle={actor.role !== "ADMIN"} />
        </DataPanel>
      ) : null}

      {active === "sound" ? (
        <DataPanel
          className="max-w-3xl"
          title={t("soundSectionTitle")}
          description={t("soundDeviceNote")}
        >
          {/* Âm thanh lưu trên thiết bị (ADR 0012); Admin không có thông báo realtime. */}
          <SoundSettingsPanel notifications={actor.role !== "ADMIN"} />
        </DataPanel>
      ) : null}

      {active === "privacy" ? (
        <PrivacyCard deletionPending={profile.status === "DELETION_PENDING"} />
      ) : null}
    </>
  );

  async function DevicesTab({
    locale,
    timeZone,
  }: {
    locale: string;
    timeZone: string;
  }) {
    const requestHeaders = await headers();
    const [sessions, current] = await Promise.all([
      listOwnSessions(actor),
      getAuth().api.getSession({ headers: requestHeaders }),
    ]);
    return (
      <SessionsList
        sessions={sessions.map((session) => ({
          id: session.id,
          device: session.device,
          browser: session.browser,
          operatingSystem: session.operatingSystem,
          current: session.id === current?.session.id,
          lastActiveLabel: formatDateTime(
            session.lastActivityAt ?? session.updatedAt,
            locale,
            timeZone,
          ),
        }))}
      />
    );
  }
}
