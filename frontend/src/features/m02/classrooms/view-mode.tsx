"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { LayoutGrid, List } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";

export type ViewMode = "grid" | "list";

const EVENT = "qllh:view-mode";

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

/** Chế độ hiển thị danh sách, mặc định dạng thẻ, nhớ theo từng màn trong trình duyệt. */
export function useViewMode(key: string) {
  const storageKey = `qllh.view.${key}`;
  const mode = useSyncExternalStore<ViewMode>(
    subscribe,
    () => (localStorage.getItem(storageKey) === "list" ? "list" : "grid"),
    () => "grid",
  );
  const setMode = useCallback(
    (next: ViewMode) => {
      localStorage.setItem(storageKey, next);
      window.dispatchEvent(new Event(EVENT));
    },
    [storageKey],
  );
  return [mode, setMode] as const;
}

export function ViewModeToggle({
  mode,
  onChange,
}: {
  mode: ViewMode;
  onChange: (mode: ViewMode) => void;
}) {
  const t = useTranslations();
  const options = [
    {
      value: "grid" as const,
      label: t("m02ClassroomsViewGrid"),
      Icon: LayoutGrid,
    },
    { value: "list" as const, label: t("m02ClassroomsViewList"), Icon: List },
  ];
  return (
    <div
      role="radiogroup"
      aria-label={t("m02ClassroomsViewLabel")}
      className="inline-flex min-h-12 shrink-0 items-center rounded-lg border bg-muted/40 p-0.5"
    >
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          aria-label={label}
          title={label}
          onClick={() => onChange(value)}
          className={cn(
            "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
            mode === value &&
              "bg-background text-foreground shadow-xs dark:bg-input/40",
          )}
        >
          <Icon className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  );
}

/** Màu nhấn ổn định theo id để thẻ cùng khóa học có cùng tông. */
const accents = [
  "from-emerald-500/20 to-teal-500/5 text-emerald-700 dark:text-emerald-300",
  "from-sky-500/20 to-indigo-500/5 text-sky-700 dark:text-sky-300",
  "from-amber-500/20 to-orange-500/5 text-amber-700 dark:text-amber-300",
  "from-rose-500/20 to-pink-500/5 text-rose-700 dark:text-rose-300",
  "from-violet-500/20 to-fuchsia-500/5 text-violet-700 dark:text-violet-300",
  "from-cyan-500/20 to-blue-500/5 text-cyan-700 dark:text-cyan-300",
  "from-lime-500/20 to-green-500/5 text-lime-700 dark:text-lime-300",
  "from-slate-500/20 to-zinc-500/5 text-slate-700 dark:text-slate-300",
];

export function accentFor(id: string) {
  // FNV-1a: phân bố đều hơn với id cuid có tiền tố giống nhau.
  let hash = 0x811c9dc5;
  for (const char of id)
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return accents[(hash >>> 0) % accents.length]!;
}
