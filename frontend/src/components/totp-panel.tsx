"use client";

import { useState } from "react";
import { Button, Input } from "@qllh/ui";
import { toast } from "@qllh/ui/components/sonner";
import { useErrorText } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { submitForm } from "@/lib/form-submit";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { PasswordInput } from "@/components/password-input";

export function TotpPanel({
  mode,
  labels,
}: {
  mode: "setup" | "challenge";
  labels: Record<
    | "password"
    | "setup"
    | "setupKey"
    | "code"
    | "verify"
    | "recovery"
    | "error",
    string
  >;
}) {
  const [uri, setUri] = useState<string>();
  const [codes, setCodes] = useState<string[]>([]);
  const errorText = useErrorText();
  const [pending, setPending] = useState(false);
  const submitGuard = useSubmitGuard(pending);

  async function enable(formData: FormData) {
    setPending(true);
    const result = await authClient.twoFactor.enable({
      password: String(formData.get("password") ?? ""),
      method: "totp",
    });
    if (result.error) {
      toast.error(errorText(result.error.code, result.error.status));
    } else if (result.data.method === "totp") {
      setUri(result.data.totpURI);
      setCodes(result.data.backupCodes);
    }
    setPending(false);
  }

  async function verify(formData: FormData) {
    setPending(true);
    const result = await authClient.twoFactor.verifyTotp({
      code: String(formData.get("code") ?? ""),
      trustDevice: false,
    });
    if (result.error) {
      toast.error(errorText(result.error.code, result.error.status));
      setPending(false);
    } else {
      window.location.assign("/admin");
    }
  }

  return (
    <div className="form">
      {mode === "setup" && !uri ? (
        <form className="form" method="post" onSubmit={submitForm(enable)}>
          <label className="field">
            <span>{labels.password}</span>
            <PasswordInput
              name="password"
              autoComplete="current-password"
              required
            />
          </label>
          <Button {...submitGuard} type="submit">
            {labels.setup}
          </Button>
        </form>
      ) : null}

      {uri ? (
        <div className="form">
          <label className="field">
            <span>{labels.setupKey}</span>
            <textarea className="input" readOnly value={uri} />
          </label>
          <strong className="field">{labels.recovery}</strong>
          <pre className="recovery-codes">{codes.join("\n")}</pre>
        </div>
      ) : null}

      {mode === "challenge" || uri ? (
        <form className="form" method="post" onSubmit={submitForm(verify)}>
          <label className="field">
            <span>{labels.code}</span>
            <Input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              minLength={6}
              maxLength={6}
              required
            />
          </label>
          <Button {...submitGuard} type="submit">
            {labels.verify}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
