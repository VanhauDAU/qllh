"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { toast } from "@qllh/ui/components/sonner";

/** Một dòng kết quả cấp tài khoản (khớp `ProvisionRow` của service). */
export type ProvisionRow = {
  email: string;
  name: string;
  outcome: string;
  code?: string;
  password?: string;
  credentialExpiresAt?: string;
};

export type CredentialState = "ACTIVE" | "CHANGED" | "EXPIRED" | "REVOKED";

/** Một tài khoản đã cấp của lớp (khớp `ClassCredentialRow` của service). */
export type ClassCredentialRow = {
  userId: string;
  studentCode: string | null;
  name: string;
  email: string;
  state: CredentialState;
  password: string | null;
  issuedAt: string;
  expiresAt: string;
  reissuable: boolean;
};

export const accountsBase = (classId: string) =>
  `/api/m02/classes/${encodeURIComponent(classId)}/accounts`;
export const accountsCsvHref = (classId: string) =>
  `${accountsBase(classId)}/export.csv`;
export const accountsPrintHref = (classId: string) =>
  `/giaovien/lop-hoc/${encodeURIComponent(classId)}/tai-khoan/in`;

export function loginUrl() {
  return typeof window === "undefined"
    ? "/login"
    : `${window.location.origin}/login`;
}

/** Văn bản dán vào nhóm chat cho một hoặc nhiều học viên. */
export function useCredentialText() {
  const t = useTranslations();
  return (rows: Array<{ name: string; email: string; password: string }>) =>
    rows
      .map((row) => t("m02AccountsCopyText", { ...row, url: loginUrl() }))
      .join("\n\n");
}

export async function copyToClipboard(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error(text);
  }
}

/** Nút sao chép nhỏ: đổi sang dấu tích một lúc sau khi chép. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useTranslations();
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={async () => {
        await copyToClipboard(text, t("m02AccountsCopied"));
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <Check aria-hidden /> : <Copy aria-hidden />}
    </Button>
  );
}

/** Mật khẩu hiển thị bằng font đơn cách, che bằng chấm khi đang ẩn. */
export function PasswordText({
  value,
  visible,
}: {
  value: string;
  visible: boolean;
}) {
  return (
    <span className="font-mono text-sm tracking-wide tabular-nums">
      {visible ? value : "•".repeat(value.length)}
    </span>
  );
}

export function RevealToggle({
  visible,
  onToggle,
}: {
  visible: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations();
  return (
    <Button type="button" variant="ghost" size="sm" onClick={onToggle}>
      {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
      {visible ? t("m02AccountsHidePasswords") : t("m02AccountsShowPasswords")}
    </Button>
  );
}
