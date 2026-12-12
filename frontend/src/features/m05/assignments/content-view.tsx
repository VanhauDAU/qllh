"use client";

import { useTranslations } from "next-intl";
import { Eye, ExternalLink, Link2 } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";
import {
  DocumentStatusBadge,
  FormatTile,
  useVersionLine,
  useVersionPreview,
} from "@/features/m04/library/library-parts";
import type { AssignmentFileView } from "./types";

/**
 * Đề bài ở dạng đọc: nội dung, tệp, liên kết. Dùng cho xem trước trong trình
 * soạn, tab Đề bài và các bản đề cũ. Nội dung là văn bản thuần, không HTML.
 */
export function AssignmentContentView({
  body,
  files,
  links,
  className,
}: {
  body: string;
  files: AssignmentFileView[];
  links: ReadonlyArray<{ url: string; label: string }>;
  className?: string;
}) {
  const t = useTranslations();
  const versionLine = useVersionLine();
  const preview = useVersionPreview();
  const empty = !body.trim() && !files.length && !links.length;
  return (
    <div className={cn("grid min-w-0 grid-cols-1 gap-5", className)}>
      {empty ? (
        <p className="text-sm text-muted-foreground">
          {t("m05AssignmentsNoContent")}
        </p>
      ) : null}
      {body.trim() ? (
        <p className="max-w-prose leading-relaxed break-words whitespace-pre-wrap">
          {body}
        </p>
      ) : null}
      {files.length ? (
        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">
            {t("m05AssignmentsFilesCount", { count: files.length })}
          </h3>
          <ul className="grid gap-2">
            {files.map((file) => {
              const ready = file.fileState === "READY";
              return (
                <li key={file.versionId}>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => preview.open(file.name, file.version)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-lg border p-2 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <FormatTile group={file.version.group} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium break-words">
                        {file.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {file.caption ||
                          versionLine(file.version, { number: false })}
                      </span>
                    </span>
                    {ready ? (
                      <Eye
                        aria-hidden
                        className="mr-1 size-4 shrink-0 text-muted-foreground"
                      />
                    ) : (
                      <DocumentStatusBadge status={file.fileState} />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {links.length ? (
        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">{t("m05AssignmentsLinks")}</h3>
          <ul className="grid gap-2">
            {links.map((link, index) => (
              <li key={`${index}:${link.url}`}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="flex min-h-12 items-center gap-3 rounded-lg border p-2 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <Link2
                    aria-hidden
                    className="ml-2 size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {link.label || link.url}
                    </span>
                    {link.label ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {link.url}
                      </span>
                    ) : null}
                  </span>
                  <ExternalLink
                    aria-hidden
                    className="mr-1 size-4 shrink-0 text-muted-foreground"
                  />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {preview.dialog}
    </div>
  );
}
