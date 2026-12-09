"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@qllh/ui/lib/utils";

/**
 * Khung cuộn ngang cho dải tab:
 * - ẩn thanh cuộn của trình duyệt;
 * - cuộn được bằng vuốt (cảm ứng, touchpad), con lăn dọc của chuột (đổi
 *   thành cuộn ngang khi trỏ chuột trên dải tab) và nút ‹ › ở mép (chỉ hiện
 *   với chuột/touchpad, khi còn tab bị khuất);
 * - tự đưa tab đang mở (`aria-current="page"`) vào giữa vùng nhìn;
 * - làm mờ mép còn tab bị khuất.
 */
export function TabScroller({
  label,
  className,
  navClassName,
  children,
}: {
  label: string;
  /** Lớp cho khung ngoài (lề, bo góc). */
  className?: string;
  /** Lớp cho vùng cuộn (đệm trong). */
  navClassName?: string;
  children: ReactNode;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const update = () => {
      const max = nav.scrollWidth - nav.clientWidth;
      // Dung sai 1px cho làm tròn subpixel.
      setEdges({ start: nav.scrollLeft > 1, end: nav.scrollLeft < max - 1 });
    };
    const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (active) {
      // Chỉ cuộn khung tab theo chiều ngang, không kéo cả trang (nav là
      // `relative` nên offsetLeft tính theo nav).
      const left =
        active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
      nav.scrollTo({ left, behavior: smooth() });
    }
    // Con lăn dọc → cuộn ngang, chỉ khi dải tab còn cuộn được theo hướng đó;
    // tới mép thì để trang cuộn dọc như bình thường.
    const wheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const max = nav.scrollWidth - nav.clientWidth;
      if (max <= 0) return;
      const towardEnd = event.deltaY > 0;
      if (towardEnd ? nav.scrollLeft >= max - 1 : nav.scrollLeft <= 1) return;
      event.preventDefault();
      nav.scrollLeft += event.deltaY;
    };
    update();
    nav.addEventListener("scroll", update, { passive: true });
    nav.addEventListener("wheel", wheel, { passive: false });
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    return () => {
      nav.removeEventListener("scroll", update);
      nav.removeEventListener("wheel", wheel);
      observer.disconnect();
    };
  }, [children]);

  const page = (direction: -1 | 1) => {
    const nav = ref.current;
    if (!nav) return;
    nav.scrollBy({
      left: direction * Math.max(nav.clientWidth * 0.7, 120),
      behavior: smooth(),
    });
  };

  const fade = 40;
  const mask =
    edges.start || edges.end
      ? `linear-gradient(to right, ${edges.start ? "transparent" : "#000"} 0, #000 ${fade}px, #000 calc(100% - ${fade}px), ${edges.end ? "transparent" : "#000"} 100%)`
      : undefined;

  return (
    <div className={cn("relative", className)}>
      <nav
        ref={ref}
        aria-label={label}
        className={cn(
          "relative overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          navClassName,
        )}
        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      >
        {children}
      </nav>
      {edges.start ? (
        <ScrollButton
          side="start"
          label={t("tabsScrollPrev")}
          onClick={() => page(-1)}
        />
      ) : null}
      {edges.end ? (
        <ScrollButton
          side="end"
          label={t("tabsScrollNext")}
          onClick={() => page(1)}
        />
      ) : null}
    </div>
  );
}

function smooth(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
}

function ScrollButton({
  side,
  label,
  onClick,
}: {
  side: "start" | "end";
  label: string;
  onClick: () => void;
}) {
  const Icon = side === "start" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      // Người dùng bàn phím đi qua từng tab (tab được focus tự cuộn vào vùng
      // nhìn), nên nút chỉ phục vụ chuột, không thêm điểm dừng Tab.
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "absolute top-1/2 z-10 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-sm transition-colors pointer-fine:flex hover:bg-muted hover:text-foreground",
        side === "start" ? "left-0" : "right-0",
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}
