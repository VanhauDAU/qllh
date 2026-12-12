"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Link2, Plus, X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { toast } from "@qllh/ui/components/sonner";

type LinkValue = { url: string; label: string };

/** Chỉ nhận liên kết `https:`; "example.com" được thêm `https://` giúp. */
export function normalizeLink(raw: string) {
  const text = raw.trim();
  try {
    const url = new URL(
      /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`,
    );
    return url.protocol === "https:" && url.hostname.includes(".")
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function LinksSection({
  links,
  max,
  onChange,
}: {
  links: readonly LinkValue[];
  max: number;
  onChange: (links: LinkValue[]) => void;
}) {
  const t = useTranslations();
  const ids = useId();
  const [adding, setAdding] = useState(false);
  return (
    <section aria-labelledby={`${ids}-links`} className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={`${ids}-links`}
          className="flex items-center gap-1.5 text-sm font-medium"
        >
          <Link2 aria-hidden className="size-4 text-muted-foreground" />
          {t("m05AssignmentsLinks")}
          {links.length ? (
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {links.length}/{max}
            </span>
          ) : null}
        </h2>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={links.length >= max}
          onClick={() => setAdding(true)}
        >
          <Plus aria-hidden />
          {t("m05AssignmentsLinkAdd")}
        </Button>
      </div>
      {links.length ? (
        <ul className="grid gap-2">
          {links.map((link, index) => (
            <li
              key={`${index}:${link.url}`}
              className="flex items-center gap-2 rounded-lg border py-1 pr-1 pl-3"
            >
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="min-w-0 flex-1 py-1 text-sm hover:underline"
              >
                <span className="block truncate font-medium">
                  {link.label || link.url}
                </span>
                {link.label ? (
                  <span className="block truncate text-xs text-muted-foreground">
                    {link.url}
                  </span>
                ) : null}
              </a>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11"
                aria-label={t("m05AssignmentsLinkRemove", {
                  name: link.label || link.url,
                })}
                onClick={() =>
                  onChange(links.filter((_, position) => position !== index))
                }
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {adding ? (
        <ActionDialog
          open
          onOpenChange={setAdding}
          title={t("m05AssignmentsLinkAdd")}
          submitLabel={t("m05AssignmentsLinkAdd")}
          reason={false}
          successText={false}
          onSubmit={async (form) => {
            const url = normalizeLink(String(form.get("url") ?? ""));
            if (!url) {
              toast.error(t("m05AssignmentsLinkInvalid"));
              return { ok: false, code: "HANDLED" };
            }
            onChange([
              ...links,
              { url, label: String(form.get("label") ?? "").trim() },
            ]);
            return { ok: true, data: null };
          }}
        >
          <Field>
            <FieldLabel htmlFor={`${ids}-url`}>
              {t("m05AssignmentsLinkUrl")}
            </FieldLabel>
            <Input
              id={`${ids}-url`}
              name="url"
              required
              inputMode="url"
              autoComplete="off"
              maxLength={2000}
              placeholder="https://"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${ids}-label`}>
              {t("m05AssignmentsLinkLabel")}
            </FieldLabel>
            <Input id={`${ids}-label`} name="label" maxLength={200} />
          </Field>
        </ActionDialog>
      ) : null}
    </section>
  );
}
