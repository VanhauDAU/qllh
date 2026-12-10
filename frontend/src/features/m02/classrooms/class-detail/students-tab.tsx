"use client";

import { useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  Copy,
  Download,
  KeyRound,
  Link2,
  MoreHorizontal,
  Printer,
  UserPlus,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { apiRequest } from "@/lib/api-client";
import { Mascot, MascotLoader } from "@/features/mascot";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { QueryLink } from "@/features/portals/shared/query-link";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import {
  accountsBase,
  accountsCsvHref,
  accountsPrintHref,
  copyToClipboard,
  RevealToggle,
  TempPassword,
  useCredentialText,
  type ClassCredentialRow,
  type CredentialState,
} from "@/features/m02/accounts/shared";
import { Card } from "./overview-tab";
import { tabHref, type ClassStudent } from "./types";

/** Màu badge theo trạng thái mật khẩu tạm (ADR 0009). */
const LOGIN_BADGE: Record<CredentialState, string> = {
  ACTIVE: "PENDING",
  CHANGED: "ACTIVE",
  EXPIRED: "EXPIRED",
  REVOKED: "CANCELLED",
};

type RosterRow = {
  key: string;
  /** Hồ sơ học viên; `null` khi chỉ có tài khoản chưa vào lớp. */
  studentId: string | null;
  code: string | null;
  name: string;
  email: string;
  /** `null` = có tài khoản giáo viên cấp nhưng chưa vào lớp (CREATED_PENDING). */
  status: string | null;
  joinedAt: string | null;
  account: ClassCredentialRow | null;
};

/** Ghép học viên của lớp với tài khoản giáo viên đã cấp theo `userId`. */
function roster(
  students: ClassStudent[],
  accounts: ClassCredentialRow[],
): RosterRow[] {
  const byUser = new Map(accounts.map((row) => [row.userId, row]));
  const rows: RosterRow[] = students.map((student) => {
    const account = student.userId ? byUser.get(student.userId) : undefined;
    if (account) byUser.delete(account.userId);
    return {
      key: student.id,
      studentId: student.studentId,
      code: student.code,
      name: student.name,
      email: student.email,
      status: student.status,
      joinedAt: student.joinedAt,
      account: account ?? null,
    };
  });
  for (const account of byUser.values())
    rows.push({
      key: account.userId,
      studentId: null,
      code: account.studentCode,
      name: account.name,
      email: account.email,
      status: null,
      joinedAt: null,
      account,
    });
  return rows;
}

/**
 * Tab Học viên của lớp: một bảng duy nhất gồm học viên và tình trạng đăng
 * nhập (mật khẩu tạm còn hiệu lực, đã đổi, hết hạn). Một nút chính "Thêm học
 * viên"; xuất CSV / in phiếu nằm trong menu "⋯"; cấp lại mật khẩu ở menu của
 * từng dòng.
 */
export function StudentsTab({
  classId,
  students,
  accounts,
  readOnly,
  onAdd,
  onChanged,
}: {
  classId: string;
  students: ClassStudent[] | null;
  accounts: ClassCredentialRow[] | null;
  readOnly: boolean;
  /** Mở hộp "Thêm học viên"; không có khi lớp không còn mở. */
  onAdd?: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const toText = useCredentialText();
  const [visible, setVisible] = useState(false);
  const [target, setTarget] = useState<ClassCredentialRow | null>(null);
  const [sendEmail, setSendEmail] = useState(true);
  const date = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: "medium" });
  const status = (value: string) =>
    value === "ACTIVE"
      ? t("m02ClassroomsActive")
      : value === "COMPLETED"
        ? t("m02ClassroomsCompleted")
        : value === "PAUSED"
          ? t("m02ClassroomsPaused")
          : value === "TRANSFERRED"
            ? t("m02ClassroomsTransferred")
            : t("m02ClassroomsWithdrawn");

  const rows = students ? roster(students, accounts ?? []) : null;
  const waiting = (rows ?? []).flatMap((row) =>
    row.account?.password
      ? [{ ...row.account, password: row.account.password }]
      : [],
  );
  const hasAccounts = Boolean(accounts?.length);
  const reissuable = !readOnly && rows?.some((row) => row.account?.reissuable);
  const studentsCsv = `/api/m02/classes/${encodeURIComponent(classId)}/students/export.csv`;

  const addButton = (variant: "default" | "outline") =>
    onAdd ? (
      <Button
        type="button"
        variant={variant}
        size={variant === "default" ? "sm" : "default"}
        onClick={onAdd}
      >
        <UserPlus aria-hidden />
        {t("m02AdmissionsAddStudents")}
      </Button>
    ) : null;

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("m02ClassroomsStudentsMore")}
        render={<Button type="button" variant="ghost" size="icon-sm" />}
      >
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem render={<a href={studentsCsv} download />}>
          <Download aria-hidden />
          {t("m02ClassroomsExportStudents")}
        </DropdownMenuItem>
        {hasAccounts ? (
          <DropdownMenuItem
            render={<a href={accountsCsvHref(classId)} download />}
          >
            <KeyRound aria-hidden />
            {t("m02AccountsDownloadCsv")}
          </DropdownMenuItem>
        ) : null}
        {waiting.length ? (
          <DropdownMenuItem
            render={
              <a
                href={accountsPrintHref(classId)}
                target="_blank"
                rel="noopener"
              />
            }
          >
            <Printer aria-hidden />
            {t("m02AccountsPrint")}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <Card
      title={
        rows
          ? t("m02ClassroomsStudentsCount", {
              count: rows.filter((row) => row.status).length,
            })
          : t("m02ClassroomsTabStudents")
      }
      aside={
        rows?.length ? (
          <div className="flex items-center gap-1">
            {addButton("default")}
            {menu}
          </div>
        ) : null
      }
    >
      {rows === null ? (
        <MascotLoader active message={t("m02ClassroomsLoading")} size="md" />
      ) : rows.length === 0 ? (
        <div
          data-mascot-area=""
          className="grid justify-items-center gap-2 py-8 text-center"
        >
          <Mascot state="empty" size="md" interactive />
          <p className="font-medium">{t("m02ClassroomsStudentsEmpty")}</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {t("m02ClassroomsStudentsEmptyHint")}
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            {onAdd ? (
              <Button type="button" onClick={onAdd}>
                <UserPlus aria-hidden />
                {t("m02AdmissionsAddStudents")}
              </Button>
            ) : null}
            <QueryLink
              href={tabHref("tuyen-sinh")}
              className={buttonVariants({ variant: "outline" })}
            >
              <Link2 aria-hidden />
              {t("m02ClassroomsShareSignupLink")}
            </QueryLink>
          </div>
        </div>
      ) : (
        <>
          {waiting.length ? (
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2">
              <KeyRound aria-hidden className="size-4 shrink-0 text-primary" />
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-medium">
                  {t("m02AccountsWaitingCount", { count: waiting.length })}
                </span>{" "}
                <span className="text-muted-foreground">
                  {t("m02AccountsWaitingHint")}
                </span>
              </p>
              <div className="-mr-2 flex flex-wrap gap-1">
                <RevealToggle
                  visible={visible}
                  onToggle={() => setVisible((value) => !value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    copyToClipboard(toText(waiting), t("m02AccountsCopied"))
                  }
                >
                  <Copy aria-hidden />
                  {t("m02AccountsCopyAll")}
                </Button>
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
            </div>
          ) : null}
          <div className="-mx-5 -mb-5 overflow-x-auto border-t">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">
                    {t("m02ClassroomsStudentCode")}
                  </TableHead>
                  <TableHead>{t("m02ClassroomsStudentName")}</TableHead>
                  <TableHead>{t("m02ClassroomsStatus")}</TableHead>
                  <TableHead>{t("m02AccountsColLogin")}</TableHead>
                  <TableHead className={reissuable ? undefined : "pr-5"}>
                    {t("m02ClassroomsJoinedAt")}
                  </TableHead>
                  {reissuable ? (
                    <TableHead className="w-12 pr-5">
                      <span className="sr-only">{t("m02AccountsActions")}</span>
                    </TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell className="pl-5 font-mono text-xs">
                      {row.code ?? "—"}
                    </TableCell>
                    <TableCell>
                      {row.studentId ? (
                        <Link
                          href={`/giaovien/hoc-vien/${encodeURIComponent(row.studentId)}`}
                          className="block w-fit font-medium hover:underline focus-visible:underline focus-visible:outline-none"
                        >
                          {row.name}
                        </Link>
                      ) : (
                        <p className="font-medium">{row.name}</p>
                      )}
                      {row.email ? (
                        <p className="text-xs text-muted-foreground">
                          {row.email}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {row.status ? (
                        <StatusBadge
                          status={row.status}
                          label={status(row.status)}
                        />
                      ) : (
                        <StatusBadge
                          status="PENDING"
                          label={t("m02AccountsNotEnrolled")}
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      <LoginCell
                        row={row}
                        visible={visible}
                        validUntil={(value) =>
                          t("m02AccountsValidUntil", { date: date(value) })
                        }
                        copyText={toText}
                      />
                    </TableCell>
                    <TableCell
                      className={`text-muted-foreground ${reissuable ? "" : "pr-5"}`}
                    >
                      {row.joinedAt ? date(row.joinedAt) : "—"}
                    </TableCell>
                    {reissuable ? (
                      <TableCell className="pr-5 text-right">
                        {row.account?.reissuable ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              aria-label={t("m02AccountsRowMenu", {
                                name: row.name,
                              })}
                              render={
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                />
                              }
                            >
                              <MoreHorizontal aria-hidden />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              <DropdownMenuItem
                                onClick={() => {
                                  setSendEmail(true);
                                  setTarget(row.account);
                                }}
                              >
                                <KeyRound aria-hidden />
                                {t("m02AccountsReissue")}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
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

/** Ô "Đăng nhập": trạng thái mật khẩu tạm, kèm mật khẩu khi còn hiệu lực. */
function LoginCell({
  row,
  visible,
  validUntil,
  copyText,
}: {
  row: RosterRow;
  visible: boolean;
  validUntil: (value: string) => string;
  copyText: ReturnType<typeof useCredentialText>;
}) {
  const t = useTranslations();
  const account = row.account;
  if (!account)
    return (
      <span className="text-muted-foreground">
        {t("m02AccountsNoPassword")}
      </span>
    );
  return (
    <div className="grid justify-items-start gap-1">
      <StatusBadge
        status={LOGIN_BADGE[account.state]}
        label={t(`m02AccountsState_${account.state}`)}
      />
      {account.password ? (
        <>
          <TempPassword
            value={account.password}
            visible={visible}
            copyLabel={t("m02AccountsCopyRow", { name: account.name })}
            copyText={copyText([
              {
                name: account.name,
                email: account.email,
                password: account.password,
              },
            ])}
          />
          <span className="text-xs text-muted-foreground">
            {validUntil(account.expiresAt)}
          </span>
        </>
      ) : null}
    </div>
  );
}
