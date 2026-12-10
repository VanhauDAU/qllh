"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, Download, Printer, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription } from "@qllh/ui/components/alert";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import {
  accountsCsvHref,
  accountsPrintHref,
  copyToClipboard,
  CopyButton,
  PasswordText,
  RevealToggle,
  useCredentialText,
  type ProvisionRow,
} from "./shared";

const OK = new Set(["CREATED", "ADDED"]);

/**
 * Kết quả sau khi tạo tài khoản: mật khẩu tạm của từng người (sao chép từng
 * dòng hoặc tất cả), tải CSV và mở trang in phiếu. Hiện một lần ngay sau khi
 * tạo; danh sách đầy đủ vẫn xem lại được ở tab Học viên của lớp.
 */
export function CredentialsResultDialog({
  classId,
  rows,
  onClose,
}: {
  classId: string;
  rows: ProvisionRow[] | null;
  onClose: () => void;
}) {
  const t = useTranslations();
  const toText = useCredentialText();
  const [visible, setVisible] = useState(true);
  const withPassword = (rows ?? []).filter(
    (row): row is ProvisionRow & { password: string } => Boolean(row.password),
  );
  const outcome = (code: string) => {
    const key = `m02AdmissionsOutcome_${code}`;
    return t.has(key) ? t(key) : code;
  };

  return (
    <Dialog open={rows !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="max-h-[90dvh] gap-5 overflow-y-auto p-5 sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>{t("m02AccountsResultTitle")}</DialogTitle>
          <DialogDescription>
            {t("m02AccountsResultDescription")}
          </DialogDescription>
        </DialogHeader>

        {withPassword.length ? (
          <Alert>
            <ShieldAlert aria-hidden />
            <AlertDescription>{t("m02AccountsShareWarning")}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {withPassword.length ? (
            <RevealToggle
              visible={visible}
              onToggle={() => setVisible((value) => !value)}
            />
          ) : (
            <span />
          )}
          {withPassword.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                copyToClipboard(toText(withPassword), t("m02AccountsCopied"))
              }
            >
              <Copy aria-hidden />
              {t("m02AccountsCopyAll")}
            </Button>
          ) : null}
        </div>

        <ul className="grid gap-2" aria-label={t("m02AccountsResultTitle")}>
          {(rows ?? []).map((row) => (
            <li
              key={row.email}
              className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{row.name}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {row.email}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                {row.password ? (
                  <>
                    <span className="rounded-md bg-muted px-2 py-1">
                      <PasswordText value={row.password} visible={visible} />
                    </span>
                    <CopyButton
                      label={t("m02AccountsCopyRow", { name: row.name })}
                      text={toText([
                        {
                          name: row.name,
                          email: row.email,
                          password: row.password,
                        },
                      ])}
                    />
                  </>
                ) : row.outcome === "ADDED" ? (
                  <span className="text-xs text-muted-foreground">
                    {t("m02AccountsExistingAccount")}
                  </span>
                ) : null}
                <StatusBadge
                  status={OK.has(row.outcome) ? "ACTIVE" : "PENDING"}
                  label={outcome(row.outcome)}
                />
              </div>
            </li>
          ))}
        </ul>

        <DialogFooter className="-mx-5 -mb-5 flex-wrap gap-2 px-5">
          {withPassword.length ? (
            <>
              <a
                href={accountsCsvHref(classId)}
                className={buttonVariants({ variant: "outline" })}
                download
              >
                <Download aria-hidden />
                {t("m02AccountsDownloadCsv")}
              </a>
              <a
                href={accountsPrintHref(classId)}
                target="_blank"
                rel="noopener"
                className={buttonVariants({ variant: "outline" })}
              >
                <Printer aria-hidden />
                {t("m02AccountsPrint")}
              </a>
            </>
          ) : null}
          <Button type="button" onClick={onClose}>
            {t("m02AccountsDone")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
