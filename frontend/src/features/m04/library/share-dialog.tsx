"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import type { ShareTarget, VersionView } from "./types";

export type ShareSource =
  | {
      kind: "documents";
      items: Array<{ id: string; name: string; versionId: string | null }>;
      /** Một tài liệu: cho chọn phiên bản (mặc định hiện tại). */
      versions?: VersionView[];
    }
  | { kind: "folder"; folderId: string; name: string };

type ShareResult = {
  results: Array<{ ok: boolean; code?: string; classId: string }>;
  created: number;
  skipped: number;
};

/**
 * Hộp thoại Chia sẻ (thiết kế 12.2): chọn lớp (lớp không ACTIVE mờ kèm lý do),
 * phiên bản, tiêu đề cho lớp, cho xem/tải, bắt đầu/hết hạn; dòng tóm tắt hậu
 * quả "N học viên của M lớp sẽ thấy tài liệu này và nhận thông báo".
 */
export function ShareDialog({
  open,
  onOpenChange,
  source,
  classId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: ShareSource;
  /** Mở từ tab lớp: chọn sẵn lớp này. */
  classId?: string;
  onDone?: () => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const idempotency = useIdempotencyKey();
  const ids = {
    title: useId(),
    description: useId(),
    starts: useId(),
    expires: useId(),
    version: useId(),
  };
  const single =
    source.kind === "documents" && source.items.length === 1
      ? source.items[0]!
      : null;
  const readyVersions =
    source.kind === "documents"
      ? (source.versions ?? []).filter((version) => version.state === "READY")
      : [];
  const [versionId, setVersionId] = useState(single?.versionId ?? "");
  const [targets, setTargets] = useState<ShareTarget[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(
    new Set(classId ? [classId] : []),
  );
  const [allowDownload, setAllowDownload] = useState(true);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const query =
      single && versionId ? `?versionId=${encodeURIComponent(versionId)}` : "";
    void apiRequest<ShareTarget[]>(`/api/m04/shares/targets${query}`).then(
      (result) => {
        if (cancelled) return;
        if (result.ok) setTargets(result.data);
        else setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, single, versionId]);

  const students = useMemo(
    () =>
      (targets ?? [])
        .filter((target) => selected.has(target.id))
        .reduce((sum, target) => sum + target.students, 0),
    [targets, selected],
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected.size) return;
    const form = new FormData(event.currentTarget);
    const startsAt = String(form.get("startsAt") ?? "");
    const expiresAt = String(form.get("expiresAt") ?? "");
    const common = {
      classIds: [...selected],
      title: String(form.get("title") ?? "") || null,
      description: String(form.get("description") ?? "") || null,
      allowDownload,
      ...(startsAt ? { startsAt: new Date(startsAt).toISOString() } : {}),
      ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
    };
    const bodies =
      source.kind === "folder"
        ? [{ ...common, folderId: source.folderId }]
        : source.items.map((item) =>
            single && versionId
              ? { ...common, versionId }
              : { ...common, documentId: item.id },
          );
    setPending(true);
    let created = 0;
    let skipped = 0;
    const codes = new Set<string>();
    for (const body of bodies) {
      const result = await apiRequest<ShareResult>("/api/m04/shares", {
        body,
        idempotencyKey: idempotency.keyFor(body),
      });
      if (!result.ok) {
        codes.add(result.code);
        skipped += selected.size;
        continue;
      }
      created += result.data.created;
      skipped += result.data.skipped;
      for (const row of result.data.results)
        if (!row.ok && row.code) codes.add(row.code);
    }
    setPending(false);
    idempotency.reset();
    if (created)
      toast.success(
        skipped
          ? t("m04LibraryShareDonePartial", { created, skipped })
          : t("m04LibraryShareDone", { created }),
      );
    for (const code of codes) toast.error(errorText(code));
    if (created) {
      onOpenChange(false);
      onDone?.();
      router.refresh();
    }
  }

  const titleText =
    source.kind === "folder"
      ? t("m04LibraryShareFolderTitle", { name: source.name })
      : single
        ? t("m04LibraryShareTitle", { name: single.name })
        : t("m04LibraryShareManyTitle", { count: source.items.length });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="max-h-[90dvh] gap-5 overflow-y-auto p-5 sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle>{titleText}</DialogTitle>
          <DialogDescription>
            {source.kind === "folder"
              ? t("m04LibraryShareFolderHint")
              : t("m04LibraryShareHint")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">
              {t("m04LibraryShareClasses")}
            </legend>
            {failed ? (
              <p role="alert" className="text-sm text-destructive">
                {t("m04LibraryLoadError")}
              </p>
            ) : !targets ? (
              <div className="grid gap-2">
                <Skeleton className="h-11" />
                <Skeleton className="h-11" />
              </div>
            ) : !targets.length ? (
              <p className="text-sm text-muted-foreground">
                {t("m04LibraryShareNoClasses")}
              </p>
            ) : (
              <ul className="grid max-h-64 gap-1 overflow-y-auto rounded-lg border p-1">
                {targets.map((target) => {
                  const disabled =
                    target.status !== "ACTIVE" ||
                    (single !== null && target.shareId !== null);
                  const reason =
                    target.status !== "ACTIVE"
                      ? t(`m04LibraryShareClassStatus_${target.status}`)
                      : target.shareId
                        ? t("m04LibraryShareAlready")
                        : t("m04LibraryShareStudents", {
                            count: target.students,
                          });
                  return (
                    <li key={target.id}>
                      <label
                        className={cn(
                          "flex min-h-11 items-center gap-3 rounded-md px-2 py-1.5 text-sm",
                          disabled
                            ? "opacity-60"
                            : "cursor-pointer hover:bg-muted",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          disabled={disabled}
                          checked={selected.has(target.id)}
                          onChange={(event) =>
                            setSelected((prev) => {
                              const next = new Set(prev);
                              if (event.target.checked) next.add(target.id);
                              else next.delete(target.id);
                              return next;
                            })
                          }
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {target.code} · {target.name}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {reason}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </fieldset>
          {single && readyVersions.length > 1 ? (
            <Field>
              <FieldLabel htmlFor={ids.version}>
                {t("m04LibraryShareVersion")}
              </FieldLabel>
              <NativeSelect
                id={ids.version}
                value={versionId}
                onChange={(event) => setVersionId(event.target.value)}
              >
                {readyVersions.map((version) => (
                  <NativeSelectOption key={version.id} value={version.id}>
                    {t("m04LibraryVersionNumber", { number: version.number })}
                    {version.id === single.versionId
                      ? ` (${t("m04LibraryCurrent")})`
                      : ""}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
          {source.kind === "documents" && single ? (
            <Field>
              <FieldLabel htmlFor={ids.title}>
                {t("m04LibraryShareTitleField")}
              </FieldLabel>
              <Input
                id={ids.title}
                name="title"
                maxLength={200}
                placeholder={single.name}
              />
              <FieldDescription>
                {t("m04LibraryShareTitleHint")}
              </FieldDescription>
            </Field>
          ) : null}
          {single ? (
            <Field>
              <FieldLabel htmlFor={ids.description}>
                {t("m04LibraryShareDescription")}
              </FieldLabel>
              <Textarea
                id={ids.description}
                name="description"
                rows={2}
                maxLength={1000}
              />
            </Field>
          ) : null}
          <label className="flex min-h-11 items-start gap-3 rounded-lg border p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={allowDownload}
              onChange={(event) => setAllowDownload(event.target.checked)}
            />
            <span>
              <span className="block font-medium">
                {t("m04LibraryShareAllowDownload")}
              </span>
              <span className="block text-xs text-muted-foreground">
                {allowDownload
                  ? t("m04LibraryShareAllowDownloadOn")
                  : t("m04LibraryShareAllowDownloadOff")}
              </span>
            </span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={ids.starts}>
                {t("m04LibraryShareStarts")}
              </FieldLabel>
              <Input id={ids.starts} name="startsAt" type="datetime-local" />
              <FieldDescription>
                {t("m04LibraryShareStartsHint")}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.expires}>
                {t("m04LibraryShareExpires")}
              </FieldLabel>
              <Input id={ids.expires} name="expiresAt" type="datetime-local" />
              <FieldDescription>
                {t("m04LibraryShareExpiresHint")}
              </FieldDescription>
            </Field>
          </div>
          <p
            aria-live="polite"
            className="rounded-lg bg-muted px-3 py-2 text-sm"
          >
            {selected.size
              ? t("m04LibraryShareSummary", {
                  students,
                  classes: selected.size,
                })
              : t("m04LibraryShareSummaryNone")}
          </p>
          <DialogFooter className="-mx-5 -mb-5 px-5">
            <DialogClose
              render={
                <Button type="button" variant="outline" className="min-h-11" />
              }
            >
              {t("actionCancel")}
            </DialogClose>
            <Button
              type="submit"
              className="min-h-11"
              disabled={pending || !selected.size}
            >
              {pending ? t("formSaving") : t("m04LibraryShareSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
