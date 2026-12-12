import { BookOpenCheck } from "lucide-react";

/** Dòng "Bài tập — Sắp có" trong một thẻ có sẵn; xóa khi các ô đã có ruột. */
export function ComingRow({ label, badge }: { label: string; badge: string }) {
  return (
    <div className="flex items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
      <BookOpenCheck aria-hidden className="size-4" />
      {label}
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{badge}</span>
    </div>
  );
}
