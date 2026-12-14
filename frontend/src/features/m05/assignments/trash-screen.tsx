"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import type { listAssignmentTrash } from "@qllh/services";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { PageHeader } from "@/features/portals/shared/page-header";
import { useLiveRouterRefresh } from "@/features/realtime/use-live-refresh";
import { apiRequest } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { ASSIGNMENT_TRASH_PATH, ASSIGNMENTS_PATH } from "../shared/links";
import { assignmentApi } from "./types";

type Trash = Awaited<ReturnType<typeof listAssignmentTrash>>;

export function AssignmentTrashScreen({
  trash,
  page,
}: {
  trash: Trash;
  page: number;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [selected, setSelected] = useState<Trash["items"][number] | null>(null);
  useLiveRouterRefresh(["assignments"]);
  return (
    <div>
      <BackButton
        fallbackHref={ASSIGNMENTS_PATH}
        fallbackLabel={t("navAssignments")}
      />
      <PageHeader title={t("m05AssignmentsTrashPage")} />
      {trash.items.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {trash.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div className="min-w-0">
                <p className="font-semibold break-words">{item.title}</p>
                <p className="text-sm text-muted-foreground">
                  {item.code} · {item.className}
                </p>
                <p className="text-sm text-muted-foreground">
                  {t("m05AssignmentsTrashDate", {
                    date: formatDateTime(item.trashedAt, locale, item.timeZone),
                  })}
                </p>
              </div>
              {trash.writable ? (
                <Button
                  variant="outline"
                  className="min-h-11 text-destructive"
                  onClick={() => setSelected(item)}
                >
                  <Trash2 aria-hidden />
                  {t("m05AssignmentsPurge")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border bg-card p-4 text-muted-foreground">
          {t("m05AssignmentsTrashEmpty")}
        </p>
      )}
      {page > 1 || trash.hasMore ? (
        <div className="mt-4 flex justify-end gap-2">
          {page > 1 ? (
            <Link
              href={`${ASSIGNMENT_TRASH_PATH}?page=${page - 1}`}
              className={buttonVariants({ variant: "outline" })}
            >
              {t("listPrevious")}
            </Link>
          ) : null}
          {trash.hasMore ? (
            <Link
              href={`${ASSIGNMENT_TRASH_PATH}?page=${page + 1}`}
              className={buttonVariants({ variant: "outline" })}
            >
              {t("listNext")}
            </Link>
          ) : null}
        </div>
      ) : null}
      {selected ? (
        <ActionDialog
          open
          onOpenChange={() => setSelected(null)}
          title={t("m05AssignmentsPurgeTitle")}
          description={t("m05AssignmentsPurgeHint", { title: selected.title })}
          submitLabel={t("m05AssignmentsPurge")}
          successText={t("m05AssignmentsPurged")}
          destructive
          reason={false}
          onSubmit={async () => {
            const result = await apiRequest(
              assignmentApi(selected.id, "/trash"),
              {
                method: "DELETE",
                body: { expectedVersion: selected.version },
              },
            );
            return !result.ok && result.code === "ASSIGNMENT_NOT_FOUND"
              ? { ok: true, data: null }
              : result;
          }}
        />
      ) : null}
    </div>
  );
}
