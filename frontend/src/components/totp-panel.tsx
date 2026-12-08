"use client";

import { useState } from "react";
import { Button, Input } from "@qllh/ui";
import { authClient } from "@/lib/auth-client";

export function TotpPanel({
  mode,
  labels,
}: {
  mode: "setup" | "challenge";
  labels: Record<
    "password" | "setup" | "code" | "verify" | "recovery" | "error",
    string
  >;
}) {
  const [uri, setUri] = useState<string>();
  const [codes, setCodes] = useState<string[]>([]);
  const [message, setMessage] = useState<string>();
  const [pending, setPending] = useState(false);

  async function enable(formData: FormData) {
    setPending(true);
    setMessage(undefined);
    const result = await authClient.twoFactor.enable({
      password: String(formData.get("password") ?? ""),
      method: "totp",
    });
    if (result.error) {
      setMessage(result.error.message ?? labels.error);
    } else if (result.data.method === "totp") {
      setUri(result.data.totpURI);
      setCodes(result.data.backupCodes);
    }
    setPending(false);
  }

  async function verify(formData: FormData) {
    setPending(true);
    setMessage(undefined);
    const result = await authClient.twoFactor.verifyTotp({
      code: String(formData.get("code") ?? ""),
      trustDevice: false,
    });
    if (result.error) {
      setMessage(result.error.message ?? labels.error);
      setPending(false);
    } else {
      window.location.assign("/admin");
    }
  }

  return (
    <div className="form">
      {mode === "setup" && !uri ? (
        <form className="form" action={enable}>
          <label className="field">
            <span>{labels.password}</span>
            <Input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <Button disabled={pending} type="submit">
            {labels.setup}
          </Button>
        </form>
      ) : null}

      {uri ? (
        <div className="form">
          <label className="field">
            <span>TOTP URI</span>
            <textarea className="input" readOnly value={uri} />
          </label>
          <strong className="field">{labels.recovery}</strong>
          <pre className="recovery-codes">{codes.join("\n")}</pre>
        </div>
      ) : null}

      {mode === "challenge" || uri ? (
        <form className="form" action={verify}>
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
          <Button disabled={pending} type="submit">
            {labels.verify}
          </Button>
        </form>
      ) : null}

      {message ? (
        <p className="alert alert-error" role="alert">
          {message}
        </p>
      ) : null}
    </div>
  );
}
