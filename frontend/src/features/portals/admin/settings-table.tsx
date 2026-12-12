import { getTranslations } from "next-intl/server";
import { Badge } from "@qllh/ui/components/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { formatDateTime } from "@/lib/format";
import { SettingEditAction } from "./setting-actions";

export type SettingOverride = {
  value: unknown;
  version: number;
  reason: string;
  updatedAt: Date;
};

export type SettingRow = {
  key: string;
  label: string;
  /** Giá trị đã định dạng để hiển thị. */
  display: string;
  /** Giá trị gốc (byte, số) gửi cho hộp sửa. */
  value: string;
  unit?: "gb" | "mb";
  /** Giá trị nhỏ nhất nhập được (mặc định 1; 5 với GB). */
  min?: number;
  /** Cấu hình bật/tắt: hộp sửa hiện lựa chọn thay cho ô số. */
  flag?: { on: string; off: string };
  override?: SettingOverride;
};

/** Bảng cấu hình Admin: giá trị, nguồn (mặc định/ghi đè), lần sửa, nút sửa. */
export async function SettingsTable({
  rows,
  locale,
  timeZone,
}: {
  rows: SettingRow[];
  locale: string;
  timeZone: string;
}) {
  const t = await getTranslations();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">{t("settingKey")}</TableHead>
          <TableHead>{t("settingValue")}</TableHead>
          <TableHead>{t("settingSource")}</TableHead>
          <TableHead>{t("emailUpdated")}</TableHead>
          <TableHead className="pr-4 text-right">
            <span className="sr-only">{t("teacherActionsColumn")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key}>
            <TableCell className="pl-4">
              <div className="font-medium">{row.label}</div>
            </TableCell>
            <TableCell className="tabular-nums">{row.display}</TableCell>
            <TableCell>
              <Badge variant={row.override ? "default" : "secondary"}>
                {row.override ? t("settingOverridden") : t("settingDefault")}
              </Badge>
              {row.override?.reason ? (
                <div
                  className="mt-1 max-w-56 truncate text-xs text-muted-foreground"
                  title={row.override.reason}
                >
                  {row.override.reason}
                </div>
              ) : null}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {row.override
                ? formatDateTime(row.override.updatedAt, locale, timeZone)
                : "—"}
            </TableCell>
            <TableCell className="pr-4 text-right">
              <SettingEditAction
                settingKey={row.key}
                label={row.label}
                value={row.value}
                unit={row.unit}
                min={row.min}
                flag={row.flag}
                version={row.override?.version}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
