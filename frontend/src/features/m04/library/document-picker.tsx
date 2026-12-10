"use client";

import { useTranslations } from "next-intl";
import type { FormatGroup } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { M04ComingSoon } from "../shared/coming-soon";

/** Một phiên bản tài liệu được chọn từ kho. */
export type PickedVersion = {
  documentId: string;
  versionId: string;
  name: string;
  group: FormatGroup;
  bytes: number | null;
};

export type DocumentPickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  multiple: boolean;
  /** Chỉ cho chọn các nhóm định dạng này (ví dụ `["AUDIO"]` cho audio từ vựng). */
  accept?: FormatGroup[];
  onPick: (versions: PickedVersion[]) => void;
};

/**
 * Hộp thoại chọn tài liệu từ kho (dùng ở tab Tài liệu lớp, đính kèm nhật ký,
 * audio từ vựng). Chỗ đặt sẵn — nhánh kho tài liệu thay phần thân, giữ nguyên
 * tên và props.
 */
export function DocumentPicker({ open, onOpenChange }: DocumentPickerProps) {
  const t = useTranslations();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="max-h-[90dvh] gap-4 overflow-y-auto p-5 sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{t("m04PickerTitle")}</DialogTitle>
        </DialogHeader>
        <M04ComingSoon description={t("m04ComingPicker")} compact />
        <DialogFooter className="-mx-5 -mb-5 px-5">
          <DialogClose
            render={
              <Button type="button" variant="outline" className="min-h-11" />
            }
          >
            {t("modalClose")}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
