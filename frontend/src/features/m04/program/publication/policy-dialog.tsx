"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  PROGRAM_PUBLICATION_LIMITS as L,
  programPolicyModes,
  type ProgramPolicyMode,
} from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import type { ProgramPolicy } from "../types";
import { ConfirmButton, Note } from "./dialog-parts";
import { ModeRadios, OffsetField } from "./timing-fields";

/**
 * Cài đặt công bố của lớp (D08): chỉ chọn sẵn phương án trong hộp công bố,
 * không tự công bố và không đổi lịch đã hẹn. Dựng khi mở, gỡ khi đóng.
 */
export function PolicyDialog({
  classId,
  policy,
  onClose,
  onSaved,
}: {
  classId: string;
  policy: ProgramPolicy;
  onClose: () => void;
  onSaved: () => unknown;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [mode, setMode] = useState<ProgramPolicyMode>(policy.defaultMode);
  const [offset, setOffset] = useState<number | null>(
    policy.defaultOffsetMinutes ?? L.offsetMinutesDefault,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = mode !== "BEFORE_START" || offset !== null;

  const save = async () => {
    setBusy(true);
    setError(null);
    const result = await apiRequest(
      `/api/m04/classes/${encodeURIComponent(classId)}/program-policy`,
      {
        method: "PUT",
        body: {
          defaultMode: mode,
          defaultOffsetMinutes: mode === "BEFORE_START" ? offset : null,
          expectedVersion: policy.version,
        },
      },
    );
    setBusy(false);
    // Lỗi lệch phiên bản: tải lại để lần bấm sau dùng số mới.
    void onSaved();
    if (!result.ok) return setError(result.code);
    toast.success(t("m04PubPolicySaved"));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="flex max-h-[92dvh] flex-col sm:max-w-md"
      >
        <DialogHeader className="pr-8">
          <DialogTitle>{t("m04PubSettings")}</DialogTitle>
          <DialogDescription>{t("m04PubPolicyBody")}</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-1 pb-1">
          {error ? (
            <Note tone="error" focus>
              <p>{errorText(error)}</p>
            </Note>
          ) : null}
          <ModeRadios<ProgramPolicyMode>
            legend={t("m04PubPolicyLabel")}
            modes={programPolicyModes}
            value={mode}
            onChange={setMode}
            disabled={busy}
            extra={(value) =>
              value === "BEFORE_START" ? (
                <OffsetField value={offset} onChange={setOffset} />
              ) : value === "ON_COMPLETION" ? (
                <p className="text-xs text-muted-foreground">
                  {t("m04PubOnCompletionHint")}
                </p>
              ) : null
            }
          />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={onClose}
          >
            {t("m04PubBack")}
          </Button>
          <ConfirmButton
            busy={busy}
            disabled={!valid}
            onClick={() => void save()}
          >
            {t("m04PubPolicySave")}
          </ConfirmButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
