"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Copy, Download, KeyRound, Printer } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { Card } from "@/features/m02/classrooms/class-detail/overview-tab";
import {
  accountsBase,
  accountsCsvHref,
  accountsPrintHref,
  copyToClipboard,
  CopyButton,
  PasswordText,
  RevealToggle,
  useCredentialText,
  type ClassCredentialRow,
  type CredentialState,
} from "./shared";

const BADGE: Record<CredentialState, string> = {
  ACTIVE: "PENDING",
  CHANGED: "ACTIVE",
  EXPIRED: "EXPIRED",
  REVOKED: "CANCELLED",
};

/**
 * Tài khoản giáo viên đã cấp cho lớp (ADR 0009): trạng thái đổi mật khẩu,
 * mật khẩu tạm còn hiệu lực (che mặc định), sao chép, cấp lại, xuất CSV và
 * in phiếu. Không hiện gì khi lớp chưa có tài khoản nào được cấp.
 */
export function ClassAccountsCard({
  classId,
  rows,
  readOnly,
  onChanged,
}: {
  classId: string;
  rows: ClassCredentialRow[] | null;
  readOnly: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const toText = useCredentialText();
  const [visible, setVisible] = useState(false);
  const [target, setTarget] = useState<ClassCredentialRow | null>(null);
  const [sendEmail, setSendEmail] = useState(true);
  if (!rows?.length) return null;
  const active = rows.filter(
    (row): row is ClassCredentialRow & { password: string } =>
      Boolean(row.password),
  );
  const date = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: "medium" });

  return (
    <Card title={t("m02AccountsPanelTitle")} className="mt-4">
      <div className="mb-3 grid gap-2">
        <p className="text-sm text-muted-foreground">
          {t("m02AccountsPanelHint")}
        </p>
        <div className="-ml-2 flex flex-wrap gap-1">
          {active.length ? (
            <>
              <RevealToggle
                visible={visible}
                onToggle={() => setVisible((value) => !value)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  copyToClipboard(toText(active), t("m02AccountsCopied"))
                }
              >
                <Copy aria-hidden />
                {t("m02AccountsCopyAll")}
              </Button>
            </>
          ) : null}
          <a
            href={accountsCsvHref(classId)}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
            download
          >
            <Download aria-hidden />
            {t("m02AccountsDownloadCsv")}
          </a>
          {active.length ? (
            <a
              href={accountsPrintHref(classId)}
              target="_blank"
              rel="noopener"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <Printer aria-hidden />
              {t("m02AccountsPrint")}
            </a>
          ) : null}
        </div>
      </div>
      <div className="-mx-5 -mb-5 overflow-x-auto border-t">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">{t("m02AccountsColName")}</TableHead>
              <TableHead>{t("m02AccountsColPassword")}</TableHead>
              <TableHead>{t("m02AccountsColStatus")}</TableHead>
              <TableHead className="pr-5 text-right">
                <span className="sr-only">{t("m02AccountsActions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.userId}>
                <TableCell className="pl-5">
                  <p className="font-medium">{row.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.studentCode ? (
                      <span className="mr-2 font-mono">{row.studentCode}</span>
                    ) : null}
                    {row.email}
                  </p>
                </TableCell>
                <TableCell>
                  {row.password ? (
                    <span className="inline-flex items-center gap-1">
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
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      {t("m02AccountsNoPassword")}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <div className="grid justify-items-start gap-1">
                    <StatusBadge
                      status={BADGE[row.state]}
                      label={t(`m02AccountsState_${row.state}`)}
                    />
                    {row.state === "ACTIVE" ? (
                      <span className="text-xs text-muted-foreground">
                        {t("m02AccountsValidUntil", {
                          date: date(row.expiresAt),
                        })}
                      </span>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="pr-5 text-right">
                  {row.reissuable && !readOnly ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSendEmail(true);
                        setTarget(row);
                      }}
                    >
                      <KeyRound aria-hidden />
                      {t("m02AccountsReissue")}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ActionDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title={t("m02AccountsReissueTitle", { name: target?.name ?? "" })}
        description={t("m02AccountsReissueDescription")}
        submitLabel={t("m02AccountsReissue")}
        successText={t("m02AccountsReissued")}
        reason={false}
        onSubmit={async () => {
          const result = await apiRequest<{ password: string }>(
            `${accountsBase(classId)}/${encodeURIComponent(target!.userId)}/reissue`,
            { body: { sendEmail } },
          );
          // Danh sách tải lại sẽ hiện mật khẩu mới ngay trong bảng.
          if (result.ok) {
            setVisible(true);
            onChanged();
          }
          return result;
        }}
      >
        <label className="flex items-start gap-3 rounded-xl border bg-muted/30 p-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={sendEmail}
            onChange={(event) => setSendEmail(event.target.checked)}
          />
          <span className="font-medium">{t("m02AccountsSendEmail")}</span>
        </label>
      </ActionDialog>
    </Card>
  );
}
