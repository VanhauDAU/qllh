"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@qllh/ui/components/alert";
import { type ApiResult, useErrorText } from "@/lib/api-client";

export type FormStatus = { ok: boolean; text: string } | null;

/** Trạng thái gửi form dùng chung cho các khối trong trang Tài khoản. */
export function useFormSubmit() {
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<FormStatus>(null);
  async function run(
    work: () => Promise<ApiResult<unknown>>,
    okText: string | (() => string),
    refresh = true,
  ) {
    setPending(true);
    setStatus(null);
    const result = await work();
    setPending(false);
    setStatus(
      result.ok
        ? { ok: true, text: typeof okText === "function" ? okText() : okText }
        : { ok: false, text: errorText(result.code) },
    );
    if (result.ok && refresh) router.refresh();
    return result.ok;
  }
  return { pending, status, setStatus, run };
}

export function FormStatusAlert({ status }: { status: FormStatus }) {
  if (!status) return null;
  return status.ok ? (
    <Alert role="status" className="border-primary/30 bg-accent">
      <CircleCheck />
      <AlertDescription className="text-accent-foreground">
        {status.text}
      </AlertDescription>
    </Alert>
  ) : (
    <Alert role="alert" variant="destructive">
      <TriangleAlert />
      <AlertDescription>{status.text}</AlertDescription>
    </Alert>
  );
}
