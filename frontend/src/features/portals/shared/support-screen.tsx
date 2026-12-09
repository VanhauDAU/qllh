"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, LoaderCircle, X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest } from "@/lib/api-client";
import { IMAGE_ACCEPT, uploadImage } from "@/lib/image-upload";
import { FormStatusAlert, useFormSubmit } from "../account/form-status";
import { DataPanel } from "./data-panel";
import { PageHeader } from "./page-header";

const MAX_IMAGES = 5;
type Attachment = { assetId: string; name: string; status: string };

/** ADMIN-029 phía người dùng: gửi yêu cầu hỗ trợ kèm tối đa 5 ảnh đã quét. */
export function SupportScreen() {
  const t = useTranslations();
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const upload = useFormSubmit();
  const send = useFormSubmit();

  async function addImage(file: File) {
    await upload.run(
      async () => {
        const result = await uploadImage("support", file);
        if (result.ok)
          setAttachments((items) => [
            ...items,
            {
              assetId: result.data.assetId,
              name: file.name,
              status: result.data.status,
            },
          ]);
        return result;
      },
      t("supportImageAdded"),
      false,
    );
  }

  return (
    <>
      <PageHeader
        title={t("navSupport")}
        description={t("supportDescription")}
      />
      <DataPanel className="max-w-3xl">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const element = event.currentTarget;
            const form = new FormData(element);
            void send
              .run(
                () =>
                  apiRequest("/api/m01/support", {
                    body: {
                      subject: form.get("subject"),
                      content: form.get("content"),
                      mediaAssetIds: attachments
                        .filter((item) => item.status === "READY")
                        .map((item) => item.assetId),
                    },
                  }),
                t("supportSent"),
                false,
              )
              .then((ok) => {
                if (!ok) return;
                element.reset();
                setAttachments([]);
              });
          }}
        >
          <FieldGroup className="gap-4 p-4">
            <Field>
              <FieldLabel htmlFor={`${id}-subject`}>
                {t("supportSubject")}
              </FieldLabel>
              <Input
                id={`${id}-subject`}
                name="subject"
                minLength={3}
                maxLength={200}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-content`}>
                {t("supportContent")}
              </FieldLabel>
              <Textarea
                id={`${id}-content`}
                name="content"
                minLength={3}
                maxLength={10000}
                rows={6}
                required
              />
            </Field>
            <Field>
              <FieldLabel>{t("supportImages")}</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                {attachments.map((item) => (
                  <span
                    key={item.assetId}
                    className="inline-flex max-w-56 items-center gap-1 rounded-md border bg-muted/40 py-1 pr-1 pl-2 text-xs"
                  >
                    <span className="truncate">{item.name}</span>
                    {item.status !== "READY" ? (
                      <span className="text-muted-foreground">
                        · {t("supportImageProcessing")}
                      </span>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t("supportImageRemove", { name: item.name })}
                      onClick={() =>
                        setAttachments((items) =>
                          items.filter(
                            (other) => other.assetId !== item.assetId,
                          ),
                        )
                      }
                    >
                      <X />
                    </Button>
                  </span>
                ))}
                <input
                  ref={fileInput}
                  type="file"
                  accept={IMAGE_ACCEPT}
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void addImage(file);
                  }}
                />
                {attachments.length < MAX_IMAGES ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={upload.pending}
                    onClick={() => fileInput.current?.click()}
                  >
                    {upload.pending ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <ImagePlus />
                    )}
                    {upload.pending
                      ? t("avatarScanning")
                      : t("supportImageAdd")}
                  </Button>
                ) : null}
              </div>
              <FieldDescription>{t("supportImagesHint")}</FieldDescription>
            </Field>
            <FormStatusAlert
              status={upload.status?.ok ? null : upload.status}
            />
            <FormStatusAlert status={send.status} />
            <Field orientation="horizontal" className="justify-end">
              <Button type="submit" disabled={send.pending || upload.pending}>
                {send.pending ? t("formSaving") : t("supportSend")}
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </DataPanel>
    </>
  );
}
