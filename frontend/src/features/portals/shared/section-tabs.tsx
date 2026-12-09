import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";

export type SectionTab = { id: string; label: string; icon?: LucideIcon };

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
}: {
  tabs: readonly SectionTab[];
  active: string;
  label: string;
}) {
  return (
    <nav aria-label={label} className="-mx-1 mb-6 overflow-x-auto px-1">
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
                )}
              >
                {Icon ? <Icon className="size-4" aria-hidden /> : null}
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
