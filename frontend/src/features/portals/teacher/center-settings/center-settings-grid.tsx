"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Archive,
  Blocks,
  Building2,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleUserRound,
  CreditCard,
  Gauge,
  Gift,
  Globe,
  HardDrive,
  IdCard,
  Info,
  Link2,
  MessageSquareHeart,
  Palette,
  PanelsTopLeft,
  Search,
  Store,
  UserRoundPlus,
  Video,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import type { MessageKey } from "@qllh/i18n";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";

/** Trạng thái đã tính sẵn ở máy chủ; chỉ chứa dữ liệu tuần tự hóa được. */
export type CenterSettingsStatus = {
  workspaceStatus: "ACTIVE" | "LOCKED" | "CLOSURE_PENDING" | "ARCHIVED";
  google: "connected" | "notConnected" | "needsReconnect" | "unavailable";
  storage: { used: string; quota: string; ratio: number };
};

type Tone = "ok" | "warn" | "muted";
type Footer = { tone: Tone; text: string; ratio?: number };

type SettingItem = {
  id: string;
  label: MessageKey;
  hint: MessageKey;
  icon: LucideIcon;
  /** Không có `href`: chức năng chưa mở. */
  href?: string;
  danger?: boolean;
};

type SettingGroup = {
  id: string;
  title: MessageKey;
  description: MessageKey;
  icon: LucideIcon;
  items: SettingItem[];
};

const WORKSPACE = "/giaovien/workspace";

const GROUPS: SettingGroup[] = [
  {
    id: "brand",
    title: "csGroupBrand",
    description: "csGroupBrandDesc",
    icon: Store,
    items: [
      {
        id: "profile",
        label: "csProfile",
        hint: "csProfileHint",
        icon: Building2,
        href: `${WORKSPACE}?tab=brand`,
      },
      {
        id: "appearance",
        label: "csAppearance",
        hint: "csAppearanceHint",
        icon: Palette,
        href: `${WORKSPACE}?tab=appearance`,
      },
      {
        id: "link",
        label: "csLink",
        hint: "csLinkHint",
        icon: Link2,
        href: `${WORKSPACE}?tab=link`,
      },
    ],
  },
  {
    id: "public",
    title: "csGroupPublic",
    description: "csGroupPublicDesc",
    icon: Globe,
    items: [
      {
        id: "admission-pages",
        label: "csAdmissionPages",
        hint: "csAdmissionPagesHint",
        icon: UserRoundPlus,
        href: "/giaovien/lop-hoc",
      },
      {
        id: "public-profile",
        label: "csPublicProfile",
        hint: "csPublicProfileHint",
        icon: IdCard,
        href: "/giaovien/public-profile",
      },
      {
        id: "website",
        label: "csWebsite",
        hint: "csWebsiteHint",
        icon: PanelsTopLeft,
      },
      {
        id: "feedback",
        label: "csFeedback",
        hint: "csFeedbackHint",
        icon: MessageSquareHeart,
      },
    ],
  },
  {
    id: "money",
    title: "csGroupMoney",
    description: "csGroupMoneyDesc",
    icon: Wallet,
    items: [
      {
        id: "referral",
        label: "csReferral",
        hint: "csReferralHint",
        icon: Gift,
        href: "/giaovien/referrals",
      },
      {
        id: "tuition",
        label: "csTuition",
        hint: "csTuitionHint",
        icon: CreditCard,
      },
    ],
  },
  {
    id: "integrations",
    title: "csGroupIntegrations",
    description: "csGroupIntegrationsDesc",
    icon: Blocks,
    items: [
      {
        id: "google-meet",
        label: "csGoogleMeet",
        hint: "csGoogleMeetHint",
        icon: Video,
        href: `${WORKSPACE}?tab=integrations`,
      },
    ],
  },
  {
    id: "data",
    title: "csGroupData",
    description: "csGroupDataDesc",
    icon: Gauge,
    items: [
      {
        id: "usage",
        label: "csUsage",
        hint: "csUsageHint",
        icon: HardDrive,
        href: `${WORKSPACE}?tab=overview`,
      },
      {
        id: "closure",
        label: "csClosure",
        hint: "csClosureHint",
        icon: Archive,
        href: `${WORKSPACE}?tab=link`,
        danger: true,
      },
    ],
  },
];

const TOTAL = GROUPS.reduce((sum, group) => sum + group.items.length, 0);

/** So khớp không phân biệt hoa thường và dấu tiếng Việt ("mau" khớp "Màu"). */
function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLocaleLowerCase();
}

const TONE: Record<Tone, { icon: LucideIcon; className: string }> = {
  ok: {
    icon: CircleCheck,
    className: "text-emerald-700 dark:text-emerald-300",
  },
  warn: { icon: CircleAlert, className: "text-amber-700 dark:text-amber-300" },
  muted: { icon: Info, className: "text-muted-foreground" },
};

/**
 * Lưới cài đặt trung tâm: mỗi thẻ một chủ đề, mỗi dòng mở đúng trang/tab cần
 * sửa; chân thẻ cho biết trạng thái hiện tại. Ô tìm kiếm lọc ngay trên trang.
 */
export function CenterSettingsGrid({
  status,
}: {
  status: CenterSettingsStatus;
}) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query.trim());
  const needle = fold(deferred);

  const footers: Partial<Record<string, Footer>> = {
    brand: {
      ACTIVE: { tone: "ok" as const, text: t("csStatusActive") },
      LOCKED: { tone: "warn" as const, text: t("csStatusLocked") },
      CLOSURE_PENDING: { tone: "warn" as const, text: t("csStatusClosing") },
      ARCHIVED: { tone: "muted" as const, text: t("csStatusArchived") },
    }[status.workspaceStatus],
    public: { tone: "muted", text: t("csPublicStatus") },
    integrations: {
      connected: { tone: "ok" as const, text: t("csGoogleConnected") },
      notConnected: { tone: "muted" as const, text: t("csGoogleNotConnected") },
      needsReconnect: { tone: "warn" as const, text: t("csGoogleReconnect") },
      unavailable: { tone: "muted" as const, text: t("csGoogleUnavailable") },
    }[status.google],
    data: {
      tone: status.storage.ratio >= 0.8 ? "warn" : "muted",
      text: t("csStorageUsed", {
        used: status.storage.used,
        quota: status.storage.quota,
      }),
      ratio: status.storage.ratio,
    },
  };

  // Khớp theo từng mục; gõ đúng tên nhóm thì hiện cả nhóm.
  const visible = GROUPS.map((group) => {
    if (!needle || fold(t(group.title)).includes(needle)) return group;
    return {
      ...group,
      items: group.items.filter((item) =>
        fold(`${t(item.label)} ${t(item.hint)}`).includes(needle),
      ),
    };
  }).filter((group) => group.items.length);
  const matched = visible.reduce((sum, group) => sum + group.items.length, 0);

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={t("csSearchLabel")}
            placeholder={t("csSearchPlaceholder")}
            className="h-11 w-full rounded-xl border bg-card pr-10 pl-9 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("csClearSearch")}
              className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {deferred
            ? t("csCountFiltered", { count: matched, query: deferred })
            : t("csCount", { count: TOTAL })}
        </p>
      </div>

      {visible.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((group) => (
            <SettingsCard
              key={group.id}
              group={group}
              footer={footers[group.id]}
            />
          ))}
        </div>
      ) : (
        <div className="grid place-items-center gap-1 rounded-xl border border-dashed bg-card/60 px-4 py-12 text-center">
          <Search className="mb-2 size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">
            {t("csNoResult", { query: deferred })}
          </p>
          <p className="text-sm text-muted-foreground">{t("csNoResultHint")}</p>
        </div>
      )}

      <aside className="flex flex-col gap-3 rounded-xl border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium">{t("csAccountTitle")}</p>
          <p className="text-sm text-muted-foreground">{t("csAccountHint")}</p>
        </div>
        <Link
          href="/giaovien/account"
          className={cn(buttonVariants({ variant: "outline" }), "shrink-0")}
        >
          <CircleUserRound aria-hidden />
          {t("csAccountAction")}
        </Link>
      </aside>
    </div>
  );
}

function SettingsCard({
  group,
  footer,
}: {
  group: SettingGroup;
  footer?: Footer;
}) {
  const t = useTranslations();
  const Icon = group.icon;
  const headingId = `cs-${group.id}`;
  const tone = footer ? TONE[footer.tone] : null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex h-full flex-col rounded-xl border bg-card shadow-xs"
    >
      <header className="flex items-start gap-3 p-4 pb-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id={headingId} className="text-sm font-semibold">
            {t(group.title)}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t(group.description)}
          </p>
        </div>
      </header>
      <ul className="grid gap-0.5 px-2 pb-2">
        {group.items.map((item) => (
          <li key={item.id}>
            <SettingRow item={item} />
          </li>
        ))}
      </ul>
      {footer && tone ? (
        <footer className="mt-auto grid gap-2 border-t px-4 py-2.5">
          <p
            className={cn(
              "flex items-center gap-1.5 text-xs font-medium",
              tone.className,
            )}
          >
            <tone.icon className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">{footer.text}</span>
          </p>
          {footer.ratio !== undefined ? (
            <div
              aria-hidden
              className="h-1.5 overflow-hidden rounded-full bg-muted"
            >
              <div
                className={cn(
                  "h-full rounded-full",
                  footer.ratio >= 1
                    ? "bg-destructive"
                    : footer.ratio >= 0.8
                      ? "bg-amber-500"
                      : "bg-primary",
                )}
                style={{
                  width: `${Math.min(Math.max(footer.ratio, 0), 1) * 100}%`,
                }}
              />
            </div>
          ) : null}
        </footer>
      ) : null}
    </section>
  );
}

function SettingRow({ item }: { item: SettingItem }) {
  const t = useTranslations();
  const Icon = item.icon;
  const body = (
    <>
      <Icon
        aria-hidden
        className={cn(
          "size-4 shrink-0",
          item.danger ? "text-destructive" : "text-muted-foreground",
        )}
      />
      <span className="grid min-w-0 flex-1 leading-tight">
        <span
          className={cn(
            "truncate text-sm",
            item.danger && "text-destructive",
            !item.href && "text-muted-foreground",
          )}
        >
          {t(item.label)}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {t(item.hint)}
        </span>
      </span>
    </>
  );
  const rowClass =
    "flex min-h-11 items-center gap-3 rounded-lg px-2.5 py-1.5 text-left";

  if (!item.href)
    return (
      <div aria-disabled className={cn(rowClass, "cursor-default opacity-80")}>
        {body}
        <span className="shrink-0 rounded-full border px-1.5 py-px text-[10px] leading-4 font-medium text-muted-foreground">
          {t("shellPlanned")}
        </span>
      </div>
    );

  return (
    <Link
      href={item.href}
      className={cn(
        rowClass,
        "group outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      {body}
      <ChevronRight
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none"
      />
    </Link>
  );
}
