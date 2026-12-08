"use client";

import { useState } from "react";
import { Button } from "@qllh/ui";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({
  label,
  returnTo,
}: {
  label: string;
  returnTo: string;
}) {
  const [pending, setPending] = useState(false);

  async function handleSignOut() {
    setPending(true);
    await authClient.signOut();
    window.location.assign(returnTo);
  }

  return (
    <Button
      type="button"
      variant="secondary"
      disabled={pending}
      onClick={handleSignOut}
    >
      {label}
    </Button>
  );
}
