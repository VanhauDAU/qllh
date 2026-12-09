import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";
import { TabScroller } from "./tab-scroller";

export type SectionTab = {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** Nhãn nhỏ cạnh tên tab, ví dụ "Sắp có"; tab có nhãn hiển thị mờ hơn. */
  badge?: string;
};

/** Chọn tab từ `?tab=`; tab lạ quay về tab đầu. */
export function pickTab<T extends readonly SectionTab[]>(
  tabs: T,
  value: string | undefined,
): T[number]["id"] {
  return tabs.some((tab) => tab.id === value) ? value! : tabs[0]!.id;
}

/**
 * Thanh tab dạng link (`?tab=`): server chỉ dựng nội dung tab đang mở,
 * nút Quay lại của trình duyệt và link chia sẻ đều đúng tab.
 */
export function SectionTabs({
  tabs,
  active,
  label,
  variant = "underline",
}: {
  tabs: readonly SectionTab[];
  active: string;
  label: string;
  /** `pills`: khung có nền, tab đang mở tô màu chủ đạo (dùng ở trang chi tiết). */
  variant?: "underline" | "pills";
}) {
  if (variant === "pills")
    return (
      <div className="mb-6 rounded-2xl border bg-card p-1.5 shadow-xs">
        <TabScroller label={label} navClassName="rounded-xl">
          <ul className="flex min-w-max gap-1">
            {tabs.map((tab, index) => {
              const current = tab.id === active;
              const Icon = tab.icon;
              return (
                <li key={tab.id}>
                  <Link
                    href={index === 0 ? "?" : `?tab=${tab.id}`}
                    scroll={false}
                    aria-current={current ? "page" : undefined}
                    title={
                      tab.badge ? `${tab.label} · ${tab.badge}` : undefined
                    }
                    className={cn(
                      "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      current
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : tab.badge
                          ? "text-muted-foreground/70 hover:bg-muted hover:text-muted-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {Icon ? <Icon className="size-4" aria-hidden /> : null}
                    {tab.label}
                    {tab.badge ? (
                      <span className="sr-only">{tab.badge}</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </TabScroller>
      </div>
    );
  return (
    <TabScroller label={label} className="-mx-1 mb-6" navClassName="px-1">
      <ul className="flex min-w-max gap-1 border-b">
        {tabs.map((tab, index) => {
          const current = tab.id === active;
          const Icon = tab.icon;
          return (
            <li key={tab.id}>
              <Link
                href={index === 0 ? "?" : `?tab=${tab.id}`}
                scroll={false}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative -mb-px flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                  current && "border-primary text-foreground",
                  tab.badge && !current && "text-muted-foreground/70",
                )}
              >
                {Icon ? <Icon className="size-4" aria-hidden /> : null}
                {tab.label}
                {tab.badge ? (
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] leading-none font-medium text-muted-foreground">
                    {tab.badge}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </TabScroller>
  );
}
