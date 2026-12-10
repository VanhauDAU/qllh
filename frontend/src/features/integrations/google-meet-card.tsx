"use client";

import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  CircleAlert,
  CircleCheck,
  CircleSlash,
  Loader2,
  ShieldCheck,
  Unplug,
  Video,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@qllh/ui/components/alert-dialog";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import {
  GOOGLE_STATUS_URL,
  useGoogleIntegration,
  type GoogleStatus,
} from "./use-google-integration";

type State = "unavailable" | "notConnected" | "connected" | "needsReconnect";

function stateOf(status: GoogleStatus): State {
  if (!status.available) return "unavailable";
  if (status.status === "NEEDS_RECONNECT") return "needsReconnect";
  return status.connected ? "connected" : "notConnected";
}

const STATE_UI = {
  unavailable: {
    label: "googleMeetStateUnavailable",
    icon: CircleSlash,
    tone: "bg-muted text-muted-foreground",
  },
  notConnected: {
    label: "googleMeetStateNotConnected",
    icon: CircleSlash,
    tone: "bg-muted text-muted-foreground",
  },
  connected: {
    label: "googleMeetStateConnected",
    icon: CircleCheck,
    tone: "bg-emerald-100 text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-200",
  },
  needsReconnect: {
    label: "googleMeetStateNeedsReconnect",
    icon: CircleAlert,
    tone: "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
  },
} as const;

/**
 * Thẻ Google Meet trong Workspace → Tích hợp (thiết kế mục 9.1): bốn trạng
 * thái, kết nối qua cửa sổ bật lên, đổi tài khoản, ngắt kết nối có xác nhận
 * và dòng quyền riêng tư.
 */
export function GoogleMeetCard() {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const google = useGoogleIntegration();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const handled = useRef(false);

  // Quay về từ Google khi trình duyệt chặn cửa sổ bật lên (chuyển cả trang).
  useEffect(() => {
    if (handled.current) return;
    const ok = searchParams.get("google");
    const error = searchParams.get("google_error");
    if (!ok && !error) return;
    handled.current = true;
    if (error) toast.error(errorText(error));
    else toast.success(t("googleMeetConnected"));
    const next = new URLSearchParams(searchParams);
    next.delete("google");
    next.delete("google_error");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [searchParams, router, pathname, errorText, t]);

  async function connect() {
    const outcome = await google.connect();
    if (outcome.ok) toast.success(t("googleMeetConnected"));
    else if (outcome.code === "REDIRECTED") toast(t("googleMeetRedirecting"));
    else toast.error(errorText(outcome.code));
  }

  async function disconnect() {
    setDisconnecting(true);
    const result = await apiRequest<{ revokeFailed: boolean }>(
      GOOGLE_STATUS_URL,
      { method: "DELETE", body: {} },
    );
    setDisconnecting(false);
    setConfirmOpen(false);
    void google.refresh();
    if (!result.ok) return toast.error(errorText(result.code));
    if (result.data.revokeFailed) toast.warning(t("googleMeetRevokeFailed"));
    else toast.success(t("googleMeetDisconnected"));
  }

  const status = google.status;
  const state = status ? stateOf(status) : null;
  const ui = state ? STATE_UI[state] : null;

  return (
    <section className="max-w-3xl overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs">
      <div className="flex flex-wrap items-start gap-4 p-4 sm:p-5">
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"
        >
          <Video className="size-5" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">
              {t("googleMeetCardTitle")}
            </h2>
            {ui ? (
              <Badge
                variant="secondary"
                className={cn("gap-1 border-transparent", ui.tone)}
              >
                <ui.icon aria-hidden className="size-3.5" />
                {t(ui.label)}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {t("googleMeetCardDesc")}
          </p>
        </div>
      </div>

      <div className="grid gap-4 border-t px-4 py-4 sm:px-5">
        {google.loading ? (
          <div className="grid gap-2" aria-busy>
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-9 w-36" />
          </div>
        ) : !status ? (
          <p className="text-sm text-destructive">
            {t("googleMeetLoadFailed")}
          </p>
        ) : state === "unavailable" ? (
          <p className="text-sm text-muted-foreground">
            {status.unavailableReason === "DISABLED"
              ? t("googleMeetUnavailableDisabled")
              : t("googleMeetUnavailableEnv")}
          </p>
        ) : (
          <>
            <div className="grid gap-1 text-sm">
              {status.email ? (
                <p className="font-medium break-all">
                  {t("googleMeetConnectedAs", { email: status.email })}
                </p>
              ) : null}
              {state === "connected" && status.connectedAt ? (
                <p className="text-muted-foreground">
                  {t("googleMeetConnectedSince", {
                    date: format.dateTime(new Date(status.connectedAt), {
                      dateStyle: "medium",
                    }),
                  })}
                </p>
              ) : null}
              {state === "notConnected" ? (
                <p className="text-muted-foreground">
                  {t("googleMeetNotConnectedHint")}
                </p>
              ) : null}
              {state === "needsReconnect" ? (
                <p className="flex items-start gap-1.5 text-amber-800 dark:text-amber-300">
                  <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {t("googleMeetNeedsReconnectHint")}
                </p>
              ) : null}
              {state === "connected" &&
              status.differsFromLogin &&
              status.email ? (
                <p className="text-muted-foreground">
                  {t("googleMeetDiffersFromLogin", { email: status.email })}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={state === "connected" ? "outline" : "default"}
                disabled={google.connecting}
                onClick={() => void connect()}
                className="min-h-10"
              >
                {google.connecting ? (
                  <Loader2 aria-hidden className="animate-spin" />
                ) : null}
                {google.connecting
                  ? t("googleMeetConnecting")
                  : state === "connected"
                    ? t("googleMeetChangeAccount")
                    : state === "needsReconnect"
                      ? t("googleMeetReconnect")
                      : t("googleMeetConnect")}
              </Button>
              {state !== "notConnected" ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={google.connecting || disconnecting}
                  onClick={() => setConfirmOpen(true)}
                  className="min-h-10 text-destructive hover:text-destructive"
                >
                  <Unplug aria-hidden />
                  {t("googleMeetDisconnect")}
                </Button>
              ) : null}
            </div>
          </>
        )}
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck aria-hidden className="mt-px size-3.5 shrink-0" />
          {t("googleMeetPrivacy")}
        </p>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("googleMeetDisconnectTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("googleMeetDisconnectBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disconnecting}>
              {t("actionCancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={disconnecting}
              onClick={() => void disconnect()}
            >
              {disconnecting ? (
                <Loader2 aria-hidden className="animate-spin" />
              ) : null}
              {t("googleMeetDisconnect")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
