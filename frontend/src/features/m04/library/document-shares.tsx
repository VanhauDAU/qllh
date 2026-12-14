"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRightLeft,
  CalendarDays,
  ClipboardList,
  MoreHorizontal,
  Pencil,
  Share2,
  Undo2,
} from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { Textarea } from "@qllh/ui/components/textarea";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { apiRequest } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import {
  assignmentHref,
  ASSIGNMENT_TRASH_PATH,
} from "@/features/m05/shared/links";
import { ShareStateBadge } from "./library-parts";
import type { DetailView } from "./document-detail";

type ShareItem = DetailView["usage"]["shares"][number];
/** Phần chia sẻ các hộp thoại cần (dùng chung với tab Tài liệu của lớp). */
export type ShareEditable = Pick<
  ShareItem,
  "id" | "title" | "description" | "allowDownload" | "expiresAt" | "version"
> & { label: string };
type SwitchPreview = {
  className: string;
  fromNumber: number;
  to: { number: number };
  targetShareId: string | null;
  lessons: Array<{
    id: string;
    lessonCode: string;
    lessonTitle: string | null;
    lessonStartsAt: string;
  }>;
};
type Impact = {
  students: number;
  lessons: Array<{ lessonCode: string }>;
  assignments: Array<{ id: string; code: string; title: string }>;
};

/** `datetime-local` theo giờ máy cho giá trị mặc định của ô nhập. */
function localInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

/**
 * Tab "Chia sẻ và nơi dùng" (thiết kế 12.2): chia sẻ theo lớp kèm trạng thái
 * và phiên bản; sửa, thu hồi (nêu số học viên mất quyền), đổi phiên bản cho
 * một lớp; danh sách buổi học và nhật ký đang gắn.
 */
export function DocumentShares({
  detail,
  timeZone,
  readOnly,
  onShare,
}: {
  detail: DetailView;
  timeZone: string;
  readOnly: boolean;
  onShare: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const numberOf = new Map(
    detail.versions.map((version) => [version.id, version.number]),
  );
  const [editing, setEditing] = useState<ShareItem | null>(null);
  const [revoking, setRevoking] = useState<ShareItem | null>(null);
  const [switching, setSwitching] = useState<ShareItem | null>(null);
  const live = detail.usage.shares.filter(
    (share) => share.state !== "REVOKED" && share.state !== "EXPIRED",
  );
  const past = detail.usage.shares.filter(
    (share) => share.state === "REVOKED" || share.state === "EXPIRED",
  );
  const canShare = !readOnly && !detail.trashedAt && Boolean(detail.current);

  const shareRow = (share: ShareItem) => (
    <li key={share.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <span className="truncate">
            {share.classCode} · {share.className}
          </span>
          <ShareStateBadge state={share.state} />
        </p>
        <p className="text-xs text-muted-foreground">
          {[
            t("m04LibraryVersionNumber", {
              number: numberOf.get(share.versionId) ?? 0,
            }),
            share.title
              ? t("m04LibraryShareShownAs", { title: share.title })
              : null,
            share.allowDownload
              ? t("m04LibraryShareCanDownload")
              : t("m04LibraryShareViewOnly"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="text-xs text-muted-foreground">
          {share.state === "REVOKED"
            ? t("m04LibraryShareRevokedOn", {
                date: formatDateTime(share.revokedAt, locale, timeZone),
                reason: share.revokeReason ?? "",
              })
            : [
                t("m04LibraryShareFrom", {
                  date: formatDateTime(share.startsAt, locale, timeZone),
                }),
                share.expiresAt
                  ? t("m04LibraryShareUntil", {
                      date: formatDateTime(share.expiresAt, locale, timeZone),
                    })
                  : t("m04LibraryShareNoExpiry"),
              ].join(" · ")}
        </p>
        {detail.current &&
        share.state !== "REVOKED" &&
        share.state !== "EXPIRED" &&
        share.versionId !== detail.current.id ? (
          <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
            {t("m04LibraryShareOutdated", { number: detail.current.number })}
          </p>
        ) : null}
      </div>
      {!readOnly && share.state !== "REVOKED" && share.state !== "EXPIRED" ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={t("m04LibraryShareActions", { name: share.className })}
            render={<Button variant="ghost" size="icon" className="size-10" />}
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => setEditing(share)}>
              <Pencil />
              {t("m04LibraryShareEdit")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={
                !detail.current || share.versionId === detail.current.id
              }
              onClick={() => setSwitching(share)}
            >
              <ArrowRightLeft />
              {t("m04LibraryShareSwitch")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setRevoking(share)}
            >
              <Undo2 />
              {t("m04LibraryShareRevoke")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  );

  return (
    <div className="grid gap-4">
      <DataPanel
        title={t("m04LibrarySharesTitle")}
        description={t("m04LibrarySharesHint")}
        actions={
          canShare ? (
            <Button className="min-h-10" onClick={onShare}>
              <Share2 aria-hidden />
              {t("m04LibraryShare")}
            </Button>
          ) : null
        }
      >
        {live.length ? (
          <ul className="divide-y">{live.map(shareRow)}</ul>
        ) : (
          <EmptyState
            icon={Share2}
            title={t("m04LibraryNoShares")}
            description={t("m04LibraryNoSharesHint")}
          />
        )}
        {past.length ? (
          <details className="border-t">
            <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm text-muted-foreground">
              {t("m04LibraryPastShares", { count: past.length })}
            </summary>
            <ul className="divide-y">{past.map(shareRow)}</ul>
          </details>
        ) : null}
      </DataPanel>
      <DataPanel
        title={t("m04LibraryUsedInLessons")}
        description={t("m04LibraryUsedInLessonsHint")}
      >
        {detail.usage.lessons.length ? (
          <ul className="divide-y">
            {detail.usage.lessons.map((lesson) => (
              <li
                key={lesson.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <CalendarDays
                  aria-hidden
                  className="size-4 text-muted-foreground"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {lesson.lessonCode}
                    {lesson.lessonTitle ? ` · ${lesson.lessonTitle}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {lesson.className} ·{" "}
                    {formatDateTime(lesson.lessonStartsAt, locale, timeZone)} ·{" "}
                    {t("m04LibraryVersionNumber", {
                      number: numberOf.get(lesson.versionId) ?? 0,
                    })}
                  </p>
                </div>
                {lesson.pending ? (
                  <span className="text-xs text-muted-foreground">
                    {t("m04LibraryLessonPending")}
                  </span>
                ) : null}
                <Link
                  href={`/giaovien/lop-hoc/${encodeURIComponent(lesson.classId)}?tab=lich-hoc`}
                  className="text-sm text-primary hover:underline"
                >
                  {t("m04LibraryOpenClass")}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={CalendarDays}
            title={t("m04LibraryNoLessons")}
            description={t("m04LibraryNoLessonsHint")}
          />
        )}
      </DataPanel>
      {detail.usage.assignments.length ? (
        <DataPanel
          title={t("m04LibraryUsedInAssignments")}
          description={t("m04LibraryUsedInAssignmentsHint")}
        >
          <ul className="divide-y">
            {detail.usage.assignments.map((assignment) => (
              <li key={`${assignment.id}:${assignment.versionId}`}>
                <Link
                  href={
                    assignment.trashedAt
                      ? ASSIGNMENT_TRASH_PATH
                      : assignmentHref(assignment.id)
                  }
                  className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
                >
                  <ClipboardList
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {assignment.code} · {assignment.title}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {assignment.className} ·{" "}
                      {t("m04LibraryVersionNumber", {
                        number: numberOf.get(assignment.versionId) ?? 0,
                      })}
                      {assignment.trashedAt
                        ? ` · ${t("m05AssignmentsTrash")}`
                        : null}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </DataPanel>
      ) : null}
      {editing ? (
        <EditShareDialog
          share={{ ...editing, label: editing.className }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {revoking ? (
        <RevokeDialog
          share={{ ...revoking, label: revoking.className }}
          onClose={() => setRevoking(null)}
        />
      ) : null}
      {switching && detail.current ? (
        <SwitchDialog
          share={{ ...switching, label: switching.className }}
          versionId={detail.current.id}
          onClose={() => setSwitching(null)}
        />
      ) : null}
    </div>
  );
}

export function EditShareDialog({
  share,
  onClose,
}: {
  share: ShareEditable;
  onClose: () => void;
}) {
  const t = useTranslations();
  const ids = {
    title: useId(),
    description: useId(),
    expires: useId(),
    download: useId(),
  };
  return (
    <ActionDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={t("m04LibraryShareEditTitle", { name: share.label })}
      submitLabel={t("m04LibraryShareEditSubmit")}
      successText={t("m04LibraryShareSaved")}
      reason={false}
      onSubmit={(form) => {
        const expires = String(form.get("expiresAt") ?? "");
        return apiRequest(`/api/m04/shares/${share.id}`, {
          method: "PATCH",
          body: {
            expectedVersion: share.version,
            title: String(form.get("title") ?? "") || null,
            description: String(form.get("description") ?? "") || null,
            allowDownload: form.get("allowDownload") === "on",
            expiresAt: expires ? new Date(expires).toISOString() : null,
          },
        });
      }}
    >
      <Field>
        <FieldLabel htmlFor={ids.title}>
          {t("m04LibraryShareTitleField")}
        </FieldLabel>
        <Input
          id={ids.title}
          name="title"
          maxLength={200}
          defaultValue={share.title ?? ""}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={ids.description}>
          {t("m04LibraryShareDescription")}
        </FieldLabel>
        <Textarea
          id={ids.description}
          name="description"
          rows={2}
          maxLength={1000}
          defaultValue={share.description ?? ""}
        />
      </Field>
      <label
        htmlFor={ids.download}
        className="flex min-h-11 items-center gap-3 text-sm"
      >
        <input
          id={ids.download}
          name="allowDownload"
          type="checkbox"
          className="size-4 accent-primary"
          defaultChecked={share.allowDownload}
        />
        {t("m04LibraryShareAllowDownload")}
      </label>
      <Field>
        <FieldLabel htmlFor={ids.expires}>
          {t("m04LibraryShareExpires")}
        </FieldLabel>
        <Input
          id={ids.expires}
          name="expiresAt"
          type="datetime-local"
          defaultValue={localInput(share.expiresAt)}
        />
        <FieldDescription>{t("m04LibraryShareExpiresHint")}</FieldDescription>
      </Field>
    </ActionDialog>
  );
}

export function RevokeDialog({
  share,
  onClose,
}: {
  share: ShareEditable;
  onClose: () => void;
}) {
  const t = useTranslations();
  const [impact, setImpact] = useState<Impact | null>(null);
  useEffect(() => {
    void apiRequest<Impact>(`/api/m04/shares/${share.id}/impact`).then(
      (result) => {
        if (result.ok) setImpact(result.data);
      },
    );
  }, [share.id]);
  return (
    <ActionDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={t("m04LibraryShareRevokeTitle", { name: share.label })}
      description={
        impact
          ? t("m04LibraryShareRevokeImpact", {
              students: impact.students,
              lessons: impact.lessons.length,
            })
          : t("m04LibraryShareRevokeHint")
      }
      submitLabel={t("m04LibraryShareRevoke")}
      successText={t("m04LibraryShareRevoked")}
      destructive
      reasonHint={t("m04LibraryShareRevokeReasonHint")}
      onSubmit={(form) =>
        apiRequest(`/api/m04/shares/${share.id}/revoke`, {
          body: { reason: String(form.get("reason") ?? "") },
        })
      }
    >
      {impact?.assignments.length ? (
        <p
          role="status"
          className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          {t("m04LibraryShareRevokeAssignments", {
            count: impact.assignments.length,
            codes: impact.assignments.map((row) => row.code).join(", "),
          })}
        </p>
      ) : null}
    </ActionDialog>
  );
}

export function SwitchDialog({
  share,
  versionId,
  onClose,
}: {
  share: ShareEditable;
  versionId: string;
  onClose: () => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const locale = useLocale();
  const [preview, setPreview] = useState<SwitchPreview | null>(null);
  const [failed, setFailed] = useState(false);
  const [lessonIds, setLessonIds] = useState<Set<string>>(new Set());
  const [revokeOld, setRevokeOld] = useState(false);
  useEffect(() => {
    void apiRequest<SwitchPreview>(
      `/api/m04/shares/${share.id}/switch-version/preview`,
      {
        body: { versionId },
      },
    ).then((result) => {
      if (!result.ok) return setFailed(true);
      setPreview(result.data);
      setLessonIds(new Set(result.data.lessons.map((lesson) => lesson.id)));
    });
  }, [share.id, versionId]);
  return (
    <ActionDialog
      open
      size="wide"
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={t("m04LibraryShareSwitchTitle", { name: share.label })}
      description={
        preview
          ? t("m04LibraryShareSwitchHint", {
              from: preview.fromNumber,
              to: preview.to.number,
            })
          : undefined
      }
      submitLabel={t("m04LibraryShareSwitchSubmit")}
      successText={t("m04LibraryShareSwitched")}
      reason={false}
      onSubmit={async (form) => {
        const result = await apiRequest(
          `/api/m04/shares/${share.id}/switch-version`,
          {
            body: {
              versionId,
              lessonDocumentIds: [...lessonIds],
              revokeOld,
              ...(revokeOld
                ? { reason: String(form.get("switchReason") ?? "") }
                : {}),
            },
          },
        );
        if (result.ok) router.refresh();
        return result;
      }}
    >
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {t("m04LibraryLoadError")}
        </p>
      ) : !preview ? (
        <Skeleton className="h-24" />
      ) : (
        <>
          {preview.lessons.length ? (
            <fieldset className="grid gap-1">
              <legend className="mb-1 text-sm font-medium">
                {t("m04LibraryShareSwitchLessons")}
              </legend>
              {preview.lessons.map((lesson) => (
                <label
                  key={lesson.id}
                  className="flex min-h-11 items-center gap-3 rounded-md px-2 text-sm hover:bg-muted"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={lessonIds.has(lesson.id)}
                    onChange={(event) =>
                      setLessonIds((prev) => {
                        const next = new Set(prev);
                        if (event.target.checked) next.add(lesson.id);
                        else next.delete(lesson.id);
                        return next;
                      })
                    }
                  />
                  <span>
                    {lesson.lessonCode}
                    {lesson.lessonTitle
                      ? ` · ${lesson.lessonTitle}`
                      : ""} · {formatDateTime(lesson.lessonStartsAt, locale)}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("m04LibraryShareSwitchNoLessons")}
            </p>
          )}
          <label className="flex min-h-11 items-start gap-3 rounded-lg border p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={revokeOld}
              onChange={(event) => setRevokeOld(event.target.checked)}
            />
            <span>
              <span className="block font-medium">
                {t("m04LibraryShareSwitchRevokeOld", {
                  number: preview.fromNumber,
                })}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t("m04LibraryShareSwitchRevokeOldHint")}
              </span>
            </span>
          </label>
          {revokeOld ? (
            <Field>
              <FieldLabel htmlFor="switch-reason">
                {t("settingReason")}
              </FieldLabel>
              <Textarea
                id="switch-reason"
                name="switchReason"
                rows={2}
                minLength={3}
                maxLength={1000}
                required
              />
            </Field>
          ) : null}
        </>
      )}
    </ActionDialog>
  );
}
