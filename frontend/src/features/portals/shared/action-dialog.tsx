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
  cancelLabel,
  destructive = false,
  reason = true,
  reasonHint,
  successText,
  size = "default",
  compactScroll = false,
  finalFocus,
  submitDisabled = false,
  children,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** `null`: không còn gì để gửi, chỉ hiện nút đóng. */
  submitLabel: React.ReactNode | null;
  cancelLabel?: React.ReactNode;
  destructive?: boolean;
  reason?: boolean;
  reasonHint?: React.ReactNode;
  /** `false`: không hiện toast (nơi gọi tự hiện kết quả chi tiết hơn). */
  successText?: React.ReactNode | false;
  size?: "default" | "wide";
  compactScroll?: boolean;
  finalFocus?: () => HTMLElement | null;
  submitDisabled?: boolean;
  children?: React.ReactNode;
  onSubmit: (form: FormData) => Promise<ApiResult>;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const router = useRouter();
  const reasonId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submitDisabled) return;
    setError(null);
    setPending(true);
    const result = await onSubmit(new FormData(event.currentTarget));
    setPending(false);
    // Kết quả hiện bằng toast; lỗi giữ hộp thoại mở để sửa và thử lại.
    if (!result.ok) {
      // `HANDLED`: onSubmit đã tự báo lỗi chi tiết hơn (ví dụ nơi đang dùng).
      if (result.code !== "HANDLED") {
        if (compactScroll) setError(errorText(result.code));
        else toast.error(errorText(result.code));
      }
      return;
    }
    if (successText !== false) toast.success(successText ?? t("actionDone"));
    router.refresh();
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <DialogContent
        closeLabel={t("modalClose")}
        finalFocus={finalFocus}
        className={
          compactScroll
            ? "flex max-h-[90dvh] flex-col gap-4 overflow-hidden p-4 sm:max-w-lg sm:p-5 [&_button]:min-h-11"
            : size === "wide"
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
        <form
          onSubmit={submit}
          className={
            compactScroll ? "flex min-h-0 flex-col gap-4" : "grid gap-5"
          }
        >
          <FieldGroup
            className={
              compactScroll ? "min-h-0 gap-4 overflow-y-auto p-1" : "gap-4"
            }
          >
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
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter
            className={compactScroll ? "shrink-0 gap-2" : "-mx-5 -mb-5 px-5"}
          >
            <DialogClose render={<Button type="button" variant="outline" />}>
              {cancelLabel ?? t("actionCancel")}
            </DialogClose>
            {submitLabel === null ? null : (
              <Button
                type="submit"
                variant={destructive ? "destructive" : "default"}
                className={
                  destructive
                    ? "text-[color-mix(in_srgb,var(--destructive)_88%,var(--foreground))]"
                    : undefined
                }
                disabled={pending || submitDisabled}
              >
                {pending ? t("formSaving") : submitLabel}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
