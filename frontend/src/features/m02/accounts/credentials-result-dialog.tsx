"use client";

import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  Copy,
  Download,
  Printer,
  RotateCw,
  ShieldAlert,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { useErrorText } from "@/lib/api-client";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import {
  accountsCsvHref,
  accountsPrintHref,
  copyToClipboard,
  TempPassword,
  useCredentialText,
} from "./shared";

/** Kết quả đã vào lớp / đã gửi: hiện màu "thành công". */
const OK = new Set(["CREATED", "ADDED", "ISSUED"]);

/** Một dòng kết quả của hộp "Thêm học viên" hoặc duyệt đơn. */
export type AddResultRow = {
  name: string;
  email: string;
  outcome: string;
  password?: string;
};

/**
 * Kết quả chung sau mọi cách thêm học viên (chọn học viên đã có, tạo tài
 * khoản, gửi link mời, duyệt đơn): mỗi người một dòng. Người vừa được tạo tài
 * khoản có mật khẩu tạm để sao chép; kèm tải CSV và in phiếu. Danh sách đầy đủ
 * vẫn xem lại được ở tab Học viên của lớp.
 */
export function CredentialsResultDialog({
  classId,
  rows,
  onClose,
  unfinished = 0,
  onRetryUnfinished,
}: {
  classId: string;
  rows: AddResultRow[] | null;
  onClose: () => void;
  /** Số người chưa được thêm (lô gửi lỗi giữa chừng). */
  unfinished?: number;
  onRetryUnfinished?: () => void;
}) {
  const t = useTranslations();
  const toText = useCredentialText();
  const errorText = useErrorText();
  const withPassword = (rows ?? []).filter(
    (row): row is AddResultRow & { password: string } => Boolean(row.password),
  );
  const hasPasswords = withPassword.length > 0;
  const outcome = (code: string) => {
    const key = `m02AdmissionsOutcome_${code}`;
    // Lô gửi lỗi giữa chừng mang mã lỗi API: hiện câu lỗi đã dịch.
    return t.has(key) ? t(key) : errorText(code);
  };

  return (
    <Dialog open={rows !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="max-h-[90dvh] gap-4 overflow-y-auto p-5 sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle>
            {hasPasswords
              ? t("m02AccountsResultTitle")
              : t("m02AccountsResultTitlePlain")}
          </DialogTitle>
          <DialogDescription>
            {hasPasswords
              ? t("m02AccountsResultDescription")
              : t("m02AccountsResultCount", { count: rows?.length ?? 0 })}
          </DialogDescription>
        </DialogHeader>

        <ul
          className="divide-y rounded-xl border"
          aria-label={t("m02AccountsResultTitlePlain")}
        >
          {(rows ?? []).map((row) => (
            <li
              key={row.email || row.name}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{row.name}</p>
                {row.email && row.email !== row.name ? (
                  <p className="truncate text-xs text-muted-foreground">
                    {row.email}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {row.password ? (
                  <TempPassword
                    value={row.password}
                    copyLabel={t("m02AccountsCopyRow", { name: row.name })}
                    copyText={toText([
                      {
                        name: row.name,
                        email: row.email,
                        password: row.password,
                      },
                    ])}
                  />
                ) : null}
                {row.password && row.outcome === "CREATED" ? null : (
                  <StatusBadge
                    status={OK.has(row.outcome) ? "ACTIVE" : "PENDING"}
                    label={outcome(row.outcome)}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>

        {unfinished > 0 ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-amber-100 p-3 text-sm text-amber-900 dark:bg-amber-400/15 dark:text-amber-200"
          >
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t("m02AdmissionsUnfinishedHint", { count: unfinished })}
          </p>
        ) : null}

        {hasPasswords ? (
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldAlert aria-hidden className="mt-px size-3.5 shrink-0" />
            {t("m02AccountsShareWarning")}
          </p>
        ) : null}

        <DialogFooter className="-mx-5 -mb-5 flex-wrap gap-2 px-5 sm:justify-between">
          {hasPasswords ? (
            <div className="flex flex-wrap gap-1">
              <a
                href={accountsCsvHref(classId)}
                className={buttonVariants({ variant: "ghost", size: "sm" })}
                download
              >
                <Download aria-hidden />
                {t("m02AccountsDownloadCsv")}
              </a>
              <a
                href={accountsPrintHref(classId)}
                target="_blank"
                rel="noopener"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                <Printer aria-hidden />
                {t("m02AccountsPrint")}
              </a>
            </div>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-2">
            {hasPasswords ? (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  copyToClipboard(toText(withPassword), t("m02AccountsCopied"))
                }
              >
                <Copy aria-hidden />
                {withPassword.length > 1
                  ? t("m02AccountsCopyAll")
                  : t("m02AccountsCopy")}
              </Button>
            ) : null}
            {unfinished > 0 && onRetryUnfinished ? (
              <Button type="button" onClick={onRetryUnfinished}>
                <RotateCw aria-hidden />
                {t("m02AdmissionsRetryUnfinished", { count: unfinished })}
              </Button>
            ) : null}
            <Button
              type="button"
              variant={unfinished > 0 ? "outline" : "default"}
              onClick={onClose}
            >
              {t("m02AccountsDone")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
