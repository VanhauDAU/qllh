"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { apiRequest, useErrorText } from "@/lib/api-client";

/**
 * Trang đích của liên kết email: gửi token đúng một lần (POST, không để token
 * trong log truy cập API) rồi hiện kết quả hoặc chuyển trang.
 */
export function TokenAction({
  token,
  kind,
}: {
  token: string;
  kind: "verify" | "access";
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const sent = useRef(false);
  const [state, setState] = useState<
    | { phase: "loading" }
    | { phase: "error"; message: string }
    | { phase: "done"; status: string; code: string | null }
  >({ phase: "loading" });

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    if (!token) {
      setState({
        phase: "error",
        message: errorText("TOKEN_INVALID_OR_EXPIRED"),
      });
      return;
    }
    void (async () => {
      if (kind === "access") {
        const result = await apiRequest("/api/m02/public/access", {
          body: { token },
        });
        if (result.ok) return router.replace("/don-dang-ky");
        return setState({ phase: "error", message: errorText(result.code) });
      }
      const result = await apiRequest<{ status: string; code: string | null }>(
        "/api/m02/public/verify",
        { body: { token } },
      );
      setState(
        result.ok
          ? {
              phase: "done",
              status: result.data.status,
              code: result.data.code,
            }
          : { phase: "error", message: errorText(result.code) },
      );
    })();
  }, [token, kind, router, errorText]);

  if (state.phase === "loading")
    return (
      <p
        className="flex items-center gap-2 text-sm text-muted-foreground"
        role="status"
      >
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        {t("m02AdmissionsProcessing")}
      </p>
    );
  if (state.phase === "error")
    return (
      <div className="grid gap-3" role="alert">
        <p className="flex items-center gap-2 font-medium">
          <CircleX className="size-5 text-destructive" aria-hidden />
          {state.message}
        </p>
        <Link className="text-link text-sm" href="/don-dang-ky">
          {t("m02AdmissionsRequestNewLink")}
        </Link>
      </div>
    );
  return (
    <div className="grid gap-3" role="status">
      <p className="flex items-center gap-2 font-medium">
        <CircleCheck className="size-5 text-primary" aria-hidden />
        {t(`m02AdmissionsVerified_${state.status}`, { code: state.code ?? "" })}
      </p>
      <p className="text-sm text-muted-foreground">
        {t("m02AdmissionsKeepCode", { code: state.code ?? "" })}
      </p>
      <Link className="text-link text-sm" href="/don-dang-ky">
        {t("m02AdmissionsViewApplication")}
      </Link>
    </div>
  );
}
