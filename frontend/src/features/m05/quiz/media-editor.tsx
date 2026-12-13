"use client";
import type { QuizQuestion } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import type { AssignmentFileView } from "../assignments/types";
import { useQuizLabels } from "./labels";

const control = "min-h-10 min-w-0 rounded-md border bg-background px-2 text-sm";
const label = "grid min-w-0 gap-1 text-sm";

export function MediaEditor({
  media,
  files,
  attachmentAnchor,
  onChange,
}: {
  media: QuizQuestion["media"];
  files: AssignmentFileView[];
  attachmentAnchor: string;
  onChange: (media: QuizQuestion["media"]) => void;
}) {
  const t = useQuizLabels();
  const options = files.filter(
    (f) =>
      f.fileState === "READY" &&
      (f.version.group === "IMAGE" || f.version.group === "AUDIO"),
  );
  return (
    <div className="grid gap-2">
      <label className={label}>
        {t.media}
        <select
          className={control}
          value=""
          disabled={!options.length || media.length >= 10}
          onChange={(event) => {
            const file = options.find(
              (f) => f.versionId === event.target.value,
            );
            if (
              file &&
              (file.version.group === "IMAGE" || file.version.group === "AUDIO")
            )
              onChange([
                ...media,
                {
                  versionId: file.versionId,
                  kind: file.version.group,
                  alt: "",
                },
              ]);
          }}
        >
          <option value="">—</option>
          {options
            .filter((f) => !media.some((m) => m.versionId === f.versionId))
            .map((file) => (
              <option key={file.versionId} value={file.versionId}>
                {file.name}
              </option>
            ))}
        </select>
      </label>
      {!options.length && (
        <p className="text-xs text-muted-foreground">{t.mediaHint}</p>
      )}
      <a
        href={`#${attachmentAnchor}`}
        className="w-fit py-1 text-sm font-medium text-primary underline underline-offset-4"
      >
        {t.openAttachments}
      </a>
      {media.map((file) => (
        <div
          key={file.versionId}
          className="flex flex-wrap items-center gap-2 rounded-md border p-2"
        >
          <span className="text-sm">
            {options.find((candidate) => candidate.versionId === file.versionId)
              ?.name ?? file.versionId}
          </span>
          {file.kind === "IMAGE" && (
            <label className={label}>
              {t.alt}
              <Input
                value={file.alt}
                maxLength={300}
                onChange={(event) =>
                  onChange(
                    media.map((item) =>
                      item.versionId === file.versionId
                        ? { ...item, alt: event.target.value }
                        : item,
                    ),
                  )
                }
              />
            </label>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange(
                media.filter((item) => item.versionId !== file.versionId),
              )
            }
          >
            {t.remove}
          </Button>
        </div>
      ))}
    </div>
  );
}
