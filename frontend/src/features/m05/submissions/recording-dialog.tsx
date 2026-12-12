"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Mic, Square } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Progress } from "@qllh/ui/components/progress";
import { useSubmissionRecording } from "./use-submission-recording";

export function RecordingDialog({
  open,
  onOpenChange,
  onUse,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUse: (file: File) => Promise<boolean>;
}) {
  const t = useTranslations();
  const recording = useSubmissionRecording();
  const [sending, setSending] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const [heard, setHeard] = useState(false);
  const unsent =
    recording.stage === "recording" || recording.stage === "review";

  useEffect(() => {
    if (!unsent) return;
    const handleUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const handleLink = (event: MouseEvent) => {
      const link =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target ||
        link.pathname === location.pathname
      )
        return;
      if (!window.confirm(t("m05SubmissionsRecordLeave"))) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", handleUnload);
    document.addEventListener("click", handleLink, true);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      document.removeEventListener("click", handleLink, true);
    };
  }, [t, unsent]);

  function close(next: boolean) {
    if (
      !next &&
      (sending || (unsent && !window.confirm(t("m05SubmissionsRecordLeave"))))
    )
      return;
    if (!next) recording.reset();
    onOpenChange(next);
  }

  function start() {
    setHeard(false);
    setUploadError(false);
    void recording.start(t("m05SubmissionsRecordName"));
  }

  async function attachRecording() {
    if (!recording.file) return;
    setSending(true);
    const accepted = await onUse(recording.file);
    setSending(false);
    if (accepted) {
      recording.reset();
      onOpenChange(false);
    } else {
      setUploadError(true);
    }
  }

  const minutes = String(Math.floor(recording.elapsed / 60)).padStart(2, "0");
  const seconds = String(recording.elapsed % 60).padStart(2, "0");
  const failureText =
    recording.failure &&
    t(
      {
        unavailable: "m05SubmissionsRecordUnavailable",
        permission: "m05SubmissionsRecordPermission",
        recording: "m05SubmissionsRecordError",
      }[recording.failure] as "m05SubmissionsRecordUnavailable",
    );
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-sm" closeLabel={t("modalClose")}>
        <DialogHeader>
          <DialogTitle>{t("m05SubmissionsRecord")}</DialogTitle>
          <DialogDescription>{t("m05SubmissionsRecordHint")}</DialogDescription>
        </DialogHeader>
        <div className="mx-auto grid w-full max-w-64 justify-items-center gap-4 py-2">
          {recording.stage === "review" && recording.url ? (
            <audio
              className="w-full"
              aria-label={t("m05SubmissionsRecordReview")}
              src={recording.url}
              controls
              onPlay={() => setHeard(true)}
            />
          ) : (
            <>
              <span className="font-mono text-3xl tabular-nums">
                {minutes}:{seconds}
              </span>
              {recording.stage === "recording" ? (
                <>
                  <Progress
                    value={recording.level * 100}
                    aria-label={t("m05SubmissionsRecordMeter")}
                  />
                  <Button
                    variant="destructive"
                    className="size-16 rounded-full"
                    aria-label={t("m05SubmissionsRecordStop")}
                    onClick={recording.stop}
                  >
                    <Square aria-hidden className="size-6 fill-current" />
                  </Button>
                  <span className="text-sm">
                    {t("m05SubmissionsRecordStop")}
                  </span>
                </>
              ) : (
                <>
                  <Button
                    className="size-16 rounded-full"
                    disabled={recording.stage === "opening"}
                    aria-label={t("m05SubmissionsRecordStart")}
                    onClick={start}
                  >
                    <Mic aria-hidden className="size-6" />
                  </Button>
                  <span className="text-sm">
                    {t(
                      recording.stage === "opening"
                        ? "loading"
                        : "m05SubmissionsRecordStart",
                    )}
                  </span>
                </>
              )}
            </>
          )}
          {failureText || uploadError ? (
            <p role="alert" className="text-center text-sm text-destructive">
              {failureText ?? t("m05SubmissionsRecordUploadError")}
            </p>
          ) : null}
        </div>
        {recording.stage === "review" ? (
          <DialogFooter>
            <Button
              className="min-h-11"
              variant="outline"
              disabled={sending}
              onClick={start}
            >
              {t("m05SubmissionsRecordRetry")}
            </Button>
            <Button
              className="min-h-11"
              disabled={!heard || sending}
              onClick={() => void attachRecording()}
            >
              {t(sending ? "loading" : "m05SubmissionsRecordUse")}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
