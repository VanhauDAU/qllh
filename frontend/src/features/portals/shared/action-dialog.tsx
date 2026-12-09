"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@qllh/ui/components/alert";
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
import { Textarea } from "@qllh/ui/components/textarea";
import { type ApiResult, useErrorText } from "@/lib/api-client";

/**
 * Hộp thoại thao tác dùng chung (ADMIN-030): nêu hậu quả, bắt nhập lý do,
 * gửi API, hiển thị lỗi đã dịch rồi làm mới dữ liệu trang.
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
  closeOnSuccess = true,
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
  closeOnSuccess?: boolean;
  successText?: React.ReactNode;
  size?: "default" | "wide";
  children?: React.ReactNode;
  onSubmit: (form: FormData) => Promise<ApiResult>;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const router = useRouter();
  const reasonId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  function change(next: boolean) {
    if (!next) {
      setError("");
      setDone(false);
    }
    onOpenChange(next);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const result = await onSubmit(new FormData(event.currentTarget));
    setPending(false);
    if (!result.ok) {
      setError(errorText(result.code));
      return;
    }
    router.refresh();
    if (closeOnSuccess) change(false);
    else setDone(true);
  }

  return (
    <Dialog open={open} onOpenChange={change}>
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
        {done ? (
          <>
            <Alert className="border-primary/30 bg-accent">
              <CircleCheck />
              <AlertDescription className="text-accent-foreground">
                {successText ?? t("actionDone")}
              </AlertDescription>
            </Alert>
            <DialogFooter className="-mx-5 -mb-5 px-5">
              <DialogClose render={<Button variant="outline" />}>
                {t("modalClose")}
              </DialogClose>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="grid gap-5">
            <FieldGroup className="gap-4">
              {children}
              {reason ? (
                <Field>
                  <FieldLabel htmlFor={reasonId}>
                    {t("settingReason")}
                  </FieldLabel>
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
              <Alert variant="destructive" role="alert">
                <TriangleAlert />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <DialogFooter className="-mx-5 -mb-5 px-5">
              <DialogClose render={<Button type="button" variant="outline" />}>
                {t("actionCancel")}
              </DialogClose>
              <Button
                type="submit"
                variant={destructive ? "destructive" : "default"}
                disabled={pending}
              >
                {pending ? t("formSaving") : submitLabel}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
