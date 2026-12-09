"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ImageIcon } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { apiRequest, useErrorText } from "@/lib/api-client";

/** Mở ảnh qua signed URL 60 giây; không lộ object key hay URL cố định. */
export function MediaLink({
  assetId,
  label,
}: {
  assetId: string;
  label: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [error, setError] = useState("");
  async function open() {
    setError("");
    const result = await apiRequest<{ downloadUrl: string }>(
      `/api/m01/media/${encodeURIComponent(assetId)}`,
    );
    if (result.ok) window.open(result.data.downloadUrl, "_blank", "noopener");
    else setError(errorText(result.code));
  }
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={() => void open()}>
        <ImageIcon />
        {label}
      </Button>
      {error ? (
        <span role="alert" className="text-xs text-destructive">
          {error || t("error")}
        </span>
      ) : null}
    </span>
  );
}
