"use client";

import { useId, useState } from "react";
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
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@qllh/ui/components/field";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { type ApiResult, useErrorText } from "@/lib/api-client";

/**
 * Hộp thoại thao tác dùng chung (ADMIN-030): nêu hậu quả, bắt nhập lý do,
 * gửi API, báo kết quả bằng toast (lỗi đã dịch) rồi làm mới dữ liệu trang.
 */
export function ActionDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  destructive = false,
  reason = true,
  reasonHint,
  successText,
  size = "default",
  children,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  submitLabel: React.ReactNode;
  destructive?: boolean;
  reason?: boolean;
  reasonHint?: React.ReactNode;
  /** `false`: không hiện toast (nơi gọi tự hiện kết quả chi tiết hơn). */
  successText?: React.ReactNode | false;
  size?: "default" | "wide";
  children?: React.ReactNode;
  onSubmit: (form: FormData) => Promise<ApiResult>;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const router = useRouter();
  const reasonId = useId();
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const result = await onSubmit(new FormData(event.currentTarget));
    setPending(false);
    // Kết quả hiện bằng toast; lỗi giữ hộp thoại mở để sửa và thử lại.
    if (!result.ok) {
      // `HANDLED`: onSubmit đã tự báo lỗi chi tiết hơn (ví dụ nơi đang dùng).
      if (result.code !== "HANDLED") toast.error(errorText(result.code));
      return;
    }
    if (successText !== false) toast.success(successText ?? t("actionDone"));
    router.refresh();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className={
          size === "wide"
            ? "max-h-[90dvh] gap-5 overflow-y-auto p-5 sm:max-w-xl"
            : "max-h-[90dvh] gap-5 overflow-y-auto p-5 sm:max-w-md"
        }
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-5">
          <FieldGroup className="gap-4">
            {children}
            {reason ? (
              <Field>
                <FieldLabel htmlFor={reasonId}>{t("settingReason")}</FieldLabel>
                <Textarea
                  id={reasonId}
                  name="reason"
                  rows={2}
                  minLength={3}
                  maxLength={1000}
                  placeholder={t("reasonPlaceholder")}
                  required
                />
                {reasonHint ? (
                  <FieldDescription>{reasonHint}</FieldDescription>
                ) : null}
              </Field>
            ) : null}
          </FieldGroup>
          <DialogFooter className="-mx-5 -mb-5 px-5">
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("actionCancel")}
            </DialogClose>
            <Button
              type="submit"
              variant={destructive ? "destructive" : "default"}
              className={
                destructive
                  ? "text-[color-mix(in_srgb,var(--destructive)_88%,var(--foreground))]"
                  : undefined
              }
              disabled={pending}
            >
              {pending ? t("formSaving") : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
