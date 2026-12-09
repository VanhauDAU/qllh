"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@qllh/ui/components/sonner";
import { type ApiResult, useErrorText } from "@/lib/api-client";

/**
 * Gửi form dùng chung: kết quả hiện bằng toast góc trên bên phải để không đẩy
 * lệch bố cục form; lỗi dùng mã lỗi đã dịch.
 */
export function useFormSubmit() {
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function run(
    work: () => Promise<ApiResult<unknown>>,
    okText: string | (() => string),
    refresh = true,
  ) {
    setPending(true);
    const result = await work();
    setPending(false);
    if (result.ok)
      toast.success(typeof okText === "function" ? okText() : okText);
    else toast.error(errorText(result.code));
    if (result.ok && refresh) router.refresh();
    return result.ok;
  }
  return { pending, run };
}
