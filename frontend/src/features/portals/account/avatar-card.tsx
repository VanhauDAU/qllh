"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, LoaderCircle } from "lucide-react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@qllh/ui/components/avatar";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import { IMAGE_ACCEPT, uploadImage } from "@/lib/image-upload";
import { FormStatusAlert, useFormSubmit } from "./form-status";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/** Thẻ danh tính + đổi ảnh đại diện (JPG/PNG/WebP ≤ 5 MB, quét virus trước khi dùng). */
export function AvatarCard({
  name,
  email,
  roleLabel,
  memberSince,
  imageUrl,
}: {
  name: string;
  email: string;
  roleLabel: string;
  memberSince: string;
  imageUrl: string | null;
}) {
  const t = useTranslations();
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<"uploading" | "scanning" | null>(null);
  const { pending, status, run } = useFormSubmit();

  async function upload(file: File) {
    let processing = false;
    await run(
      async () => {
        const result = await uploadImage("avatar", file, setStage);
        setStage(null);
        processing = result.ok && result.data.status !== "READY";
        return result;
      },
      () => (processing ? t("avatarProcessing") : t("avatarUpdated")),
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 p-6 text-center">
      <div className="relative">
        <Avatar className="size-24 text-2xl">
          {imageUrl ? <AvatarImage src={imageUrl} alt="" /> : null}
          <AvatarFallback className="bg-accent text-accent-foreground">
            {initials(name)}
          </AvatarFallback>
        </Avatar>
        <Button
          size="icon-sm"
          variant="outline"
          className="absolute right-0 bottom-0 rounded-full bg-background shadow-sm"
          disabled={pending}
          aria-label={t("avatarChange")}
          onClick={() => input.current?.click()}
        >
          {pending ? <LoaderCircle className="animate-spin" /> : <Camera />}
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      <div className="grid gap-1">
        <p className="text-lg font-semibold">{name}</p>
        <p className="text-sm break-all text-muted-foreground">{email}</p>
        <div className="mt-1 flex justify-center">
          <Badge variant="secondary">{roleLabel}</Badge>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{memberSince}</p>
      <div className="grid w-full gap-2 border-t pt-4">
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => input.current?.click()}
        >
          {stage === "scanning"
            ? t("avatarScanning")
            : stage === "uploading"
              ? t("avatarUploading")
              : t("avatarChange")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("avatarHint")}</p>
        <FormStatusAlert status={status} />
      </div>
    </div>
  );
}
