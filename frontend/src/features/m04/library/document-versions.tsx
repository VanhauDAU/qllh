"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  CheckCircle2,
  Download,
  Eye,
  MoreHorizontal,
  Pencil,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { hasUsage, useInUseText } from "./document-actions";
import {
  DocumentStatusBadge,
  teacherVersionSrc,
  useVersionLine,
} from "./library-parts";
import type { DetailView } from "./document-detail";
import type { VersionView } from "./types";

type VersionItem = DetailView["versions"][number];

/**
 * Tab Phiên bản (`DOCUMENT-030–036`): mới nhất ở trên, đánh dấu bản đang
 * dùng; đặt làm hiện tại, ghi chú thay đổi, xóa phiên bản không còn dùng.
 */
export function DocumentVersions({
  detail,
  timeZone,
  readOnly,
  onPreview,
  onNewVersion,
}: {
  detail: DetailView;
  timeZone: string;
  readOnly: boolean;
  onPreview: (version: VersionView) => void;
  onNewVersion: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const errorText = useErrorText();
  const inUseText = useInUseText();
  const versionLine = useVersionLine();
  const [noteFor, setNoteFor] = useState<VersionItem | null>(null);
  const [removing, setRemoving] = useState<VersionItem | null>(null);
  const base = `/api/m04/documents/${detail.id}/versions`;

  async function makeCurrent(version: VersionItem) {
    const result = await apiRequest(`${base}/${version.id}/make-current`, {
      body: { expectedVersion: detail.version },
    });
    if (!result.ok) return void toast.error(errorText(result.code));
    toast.success(t("m04LibraryMadeCurrent", { number: version.number }));
    router.refresh();
  }

  const versions = detail.versions.filter((version) => !version.trashed);
  return (
    <DataPanel
      title={t("m04LibraryVersionsTitle")}
      description={t("m04LibraryVersionsHint")}
      actions={
        readOnly || detail.trashedAt ? null : (
          <Button variant="outline" className="min-h-10" onClick={onNewVersion}>
            <Upload aria-hidden />
            {t("m04LibraryNewVersion")}
          </Button>
        )
      }
    >
      <ol className="divide-y">
        {versions.map((version) => (
          <li
            key={version.id}
            className="flex flex-wrap items-start gap-3 px-4 py-3"
          >
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold tabular-nums"
            >
              {version.number}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {t("m04LibraryVersionNumber", { number: version.number })}
                {version.isCurrent ? (
                  <Badge className="gap-1">
                    <CheckCircle2 aria-hidden className="size-3" />
                    {t("m04LibraryCurrent")}
                  </Badge>
                ) : null}
                {version.state !== "READY" ? (
                  <DocumentStatusBadge status={version.state} />
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground">
                {versionLine(version, { number: false })} ·{" "}
                {formatDateTime(version.createdAt, locale, timeZone)}
              </p>
              {version.changeNote ? (
                <p className="mt-1 text-sm whitespace-pre-line">
                  {version.changeNote}
                </p>
              ) : null}
              {version.state === "ERROR" && version.rejectionCode ? (
                <p className="mt-1 text-sm text-destructive">
                  {errorText(version.rejectionCode)}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-1">
              {!version.isCurrent &&
              version.state === "READY" &&
              !readOnly &&
              !detail.trashedAt ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-10"
                  onClick={() => void makeCurrent(version)}
                >
                  {t("m04LibraryMakeCurrent")}
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={t("m04LibraryVersionActions", {
                    number: version.number,
                  })}
                  render={
                    <Button variant="ghost" size="icon" className="size-10" />
                  }
                >
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem
                    disabled={version.state !== "READY"}
                    onClick={() => onPreview(version)}
                  >
                    <Eye />
                    {t("m04LibraryPreview")}
                  </DropdownMenuItem>
                  {version.group !== "LINK" ? (
                    <DropdownMenuItem
                      disabled={version.state !== "READY"}
                      render={<a href={teacherVersionSrc(version.id, true)} />}
                    >
                      <Download />
                      {t("m04PreviewDownload")}
                    </DropdownMenuItem>
                  ) : null}
                  {!readOnly ? (
                    <>
                      <DropdownMenuItem onClick={() => setNoteFor(version)}>
                        <Pencil />
                        {t("m04LibraryEditChangeNote")}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={version.isCurrent}
                        onClick={() => setRemoving(version)}
                      >
                        <Trash2 />
                        {t("m04LibraryRemoveVersion")}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </li>
        ))}
      </ol>
      {noteFor ? (
        <ActionDialog
          open
          onOpenChange={(open) => (open ? undefined : setNoteFor(null))}
          title={t("m04LibraryEditChangeNoteTitle", { number: noteFor.number })}
          submitLabel={t("m04LibrarySaveNote")}
          successText={t("m04LibraryVersionNoteSaved")}
          reason={false}
          onSubmit={(form) =>
            apiRequest(`${base}/${noteFor.id}`, {
              method: "PATCH",
              body: {
                changeNote: String(form.get("changeNote") ?? "") || null,
              },
            })
          }
        >
          <Field>
            <FieldLabel htmlFor="version-note">
              {t("m04LibraryChangeNote")}
            </FieldLabel>
            <Textarea
              id="version-note"
              name="changeNote"
              rows={3}
              maxLength={1000}
              defaultValue={noteFor.changeNote ?? ""}
              autoFocus
            />
          </Field>
        </ActionDialog>
      ) : null}
      {removing ? (
        <ActionDialog
          open
          onOpenChange={(open) => (open ? undefined : setRemoving(null))}
          title={t("m04LibraryRemoveVersionTitle", { number: removing.number })}
          description={t("m04LibraryRemoveVersionHint")}
          submitLabel={t("m04LibraryRemoveVersion")}
          successText={t("m04LibraryRemoveVersionDone", {
            number: removing.number,
          })}
          destructive
          reason={false}
          onSubmit={async () => {
            const result = await apiRequest(`${base}/${removing.id}/trash`, {
              body: {},
            });
            if (!result.ok && hasUsage(result.details)) {
              toast.error(inUseText(result.details));
              return { ok: false, code: "HANDLED" };
            }
            return result;
          }}
        />
      ) : null}
    </DataPanel>
  );
}
