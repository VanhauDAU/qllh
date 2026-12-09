"use client";

import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, RotateCcw } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Label } from "@qllh/ui/components/label";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest } from "@/lib/api-client";
import {
  BRAND_PRESETS,
  brandPreviewCss,
  brandTokens,
  DEFAULT_BRAND_COLOR,
  isBrandColor,
  type BrandTokens,
} from "@/lib/brand-theme";
import { FormStatusAlert, useFormSubmit } from "../account/form-status";

const PREVIEW_ID = "workspace-theme-preview";

/** Áp màu đang chọn lên cả trang để giáo viên thấy ngay trước khi lưu. */
function usePagePreview(color: string, saved: string) {
  useEffect(() => {
    document.getElementById(PREVIEW_ID)?.remove();
    if (color === saved) return;
    const element = document.createElement("style");
    element.id = PREVIEW_ID;
    element.textContent = brandPreviewCss(color);
    document.head.appendChild(element);
  }, [color, saved]);
  useEffect(() => () => document.getElementById(PREVIEW_ID)?.remove(), []);
}

function PreviewSurface({
  mode,
  tokens,
}: {
  mode: "light" | "dark";
  tokens: BrandTokens;
}) {
  const t = useTranslations();
  const dark = mode === "dark";
  return (
    <div
      className="grid gap-3 rounded-lg border p-4"
      style={{
        background: dark ? "#161e1b" : "#ffffff",
        color: dark ? "#e8f0ec" : "#1a2622",
        borderColor: dark ? "#26322d" : "#e1e9e5",
      }}
    >
      <p className="text-xs font-medium opacity-70">
        {dark ? t("dark") : t("light")}
      </p>
      <div
        className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-medium"
        style={{
          background: tokens["--accent"],
          color: tokens["--accent-foreground"],
        }}
      >
        <span
          className="size-2 rounded-full"
          style={{ background: tokens["--primary"] }}
        />
        {t("navWorkspace")}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="inline-flex h-8 items-center rounded-lg px-3 text-sm font-medium"
          style={{
            background: tokens["--primary"],
            color: tokens["--primary-foreground"],
          }}
        >
          {t("themePreviewButton")}
        </span>
        <span
          className="text-sm font-medium underline underline-offset-4"
          style={{
            color: dark ? tokens["--primary"] : tokens["--accent-foreground"],
          }}
        >
          {t("themePreviewLink")}
        </span>
      </div>
    </div>
  );
}

/** WS-019: giáo viên chọn màu chủ đạo cho cổng của mình (Sáng/Tối tự sinh). */
export function ThemePicker({
  workspaceId,
  brandColor,
}: {
  workspaceId: string;
  brandColor: string | null;
}) {
  const t = useTranslations();
  const id = useId();
  const saved = (brandColor ?? DEFAULT_BRAND_COLOR).toLowerCase();
  const [color, setColor] = useState(saved);
  const [hexDraft, setHexDraft] = useState(saved);
  const { pending, status, run } = useFormSubmit();
  usePagePreview(color, saved);
  const tokens = brandTokens(color);
  const isPreset = BRAND_PRESETS.some((preset) => preset.color === color);
  const dirty = color !== saved;

  function choose(next: string) {
    const value = next.toLowerCase();
    setColor(value);
    setHexDraft(value);
  }

  function save(next: string | null) {
    void run(
      () =>
        apiRequest("/api/m01/workspace/theme", {
          method: "PATCH",
          body: { workspaceId, brandColor: next },
        }),
      t("themeSaved"),
    );
  }

  return (
    <div className="grid gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="grid content-start gap-6">
        <fieldset className="grid gap-3">
          <legend className="mb-3 text-sm font-medium">
            {t("themePresets")}
          </legend>
          <div
            role="radiogroup"
            aria-label={t("themePresets")}
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            {BRAND_PRESETS.map((preset) => {
              const selected = preset.color === color;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => choose(preset.color)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg border p-2.5 text-left text-sm transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                    selected && "border-primary bg-accent/60",
                  )}
                >
                  <span
                    className="grid size-7 shrink-0 place-items-center rounded-full text-white shadow-inner"
                    style={{ background: preset.color }}
                  >
                    {selected ? <Check className="size-4" /> : null}
                  </span>
                  <span className="truncate font-medium">
                    {t(`theme_${preset.id}`)}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-2">
          <Label htmlFor={`${id}-hex`}>{t("themeCustom")}</Label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label={t("themeCustom")}
              value={color}
              onChange={(event) => choose(event.target.value)}
              className={cn(
                "size-9 shrink-0 cursor-pointer rounded-lg border bg-transparent p-1",
                !isPreset && "ring-2 ring-primary/40",
              )}
            />
            <Input
              id={`${id}-hex`}
              value={hexDraft}
              maxLength={7}
              spellCheck={false}
              className="w-32 font-mono uppercase"
              onChange={(event) => {
                const value = event.target.value.trim();
                const next = value.startsWith("#") ? value : `#${value}`;
                setHexDraft(next);
                if (isBrandColor(next)) setColor(next.toLowerCase());
              }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {t("themeCustomHint")}
          </p>
        </div>

        <FormStatusAlert status={status} />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={pending || !dirty}
            onClick={() => save(color === DEFAULT_BRAND_COLOR ? null : color)}
          >
            {pending ? t("formSaving") : t("themeSave")}
          </Button>
          {dirty ? (
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => choose(saved)}
            >
              {t("themeDiscard")}
            </Button>
          ) : null}
          {saved !== DEFAULT_BRAND_COLOR ? (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                choose(DEFAULT_BRAND_COLOR);
                save(null);
              }}
            >
              <RotateCcw />
              {t("themeReset")}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid content-start gap-3">
        <p className="text-sm font-medium">{t("themePreview")}</p>
        <PreviewSurface mode="light" tokens={tokens.light} />
        <PreviewSurface mode="dark" tokens={tokens.dark} />
        <p className="text-xs text-muted-foreground">{t("themePreviewHint")}</p>
      </div>
    </div>
  );
}
