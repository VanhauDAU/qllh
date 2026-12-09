"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { apiRequest, useErrorText } from "@/lib/api-client";

const STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;

/** ADMIN-029: Admin cập nhật trạng thái yêu cầu hỗ trợ; có audit ở server. */
export function SupportStatusSelect({
  requestId,
  status,
}: {
  requestId: string;
  status: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function change(next: string) {
    setPending(true);
    setError("");
    const result = await apiRequest("/api/m01/support", {
      method: "PATCH",
      body: { requestId, status: next },
    });
    setPending(false);
    if (result.ok) router.refresh();
    else setError(errorText(result.code));
  }
  return (
    <div className="grid gap-1">
      <NativeSelect
        size="sm"
        aria-label={t("supportStatusChange")}
        defaultValue={status}
        disabled={pending}
        onChange={(event) => void change(event.target.value)}
      >
        {STATUSES.map((value) => (
          <NativeSelectOption key={value} value={value}>
            {t(`status_${value}`)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {error ? (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      ) : null}
    </div>
  );
}
