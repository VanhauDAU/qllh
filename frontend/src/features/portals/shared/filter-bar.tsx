import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Search, X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";

export type FilterField =
  | { type: "search"; name: string; label: string; value?: string }
  | { type: "date"; name: string; label: string; value?: string }
  | {
      type: "select";
      name: string;
      label: string;
      value?: string;
      options: { value: string; label: string }[];
    };

/**
 * Thanh lọc dạng form GET: bộ lọc nằm trên URL nên có thể chia sẻ link,
 * quay lại trang trước và hoạt động cả khi JavaScript chưa tải xong.
 */
export async function FilterBar({
  basePath,
  fields,
  hidden = {},
}: {
  basePath: string;
  fields: FilterField[];
  /** Tham số giữ nguyên khi lọc/xóa lọc, ví dụ `tab` của trang nhiều tab. */
  hidden?: Record<string, string | undefined>;
}) {
  const t = await getTranslations();
  const active = fields.some((field) => field.value);
  const kept = Object.entries(hidden).filter(
    (entry): entry is [string, string] => Boolean(entry[1]),
  );
  const clearHref = kept.length
    ? `${basePath}?${new URLSearchParams(kept)}`
    : basePath;
  return (
    <form
      action={basePath}
      method="GET"
      // Điện thoại: ô tìm kiếm cả dòng, bộ lọc xếp lưới 2 cột cho gọn;
      // từ sm trở lên trải ngang trên một dòng.
      className="grid grid-cols-2 items-end gap-2 border-b p-3 sm:flex sm:flex-wrap"
    >
      {kept.map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {fields.map((field) => {
        const id = `filter-${field.name}`;
        if (field.type === "search")
          return (
            <div
              key={field.name}
              className="relative col-span-2 sm:min-w-56 sm:flex-1"
            >
              <label htmlFor={id} className="sr-only">
                {field.label}
              </label>
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id={id}
                type="search"
                name={field.name}
                defaultValue={field.value ?? ""}
                placeholder={field.label}
                className="pl-8"
              />
            </div>
          );
        if (field.type === "date")
          return (
            <div
              key={field.name}
              className="grid min-w-0 gap-1 max-[359px]:col-span-2"
            >
              <label htmlFor={id} className="text-xs text-muted-foreground">
                {field.label}
              </label>
              <Input
                id={id}
                type="date"
                name={field.name}
                defaultValue={field.value ?? ""}
                className="w-full sm:w-40"
              />
            </div>
          );
        return (
          <div key={field.name} className="grid min-w-0 gap-1">
            <label htmlFor={id} className="text-xs text-muted-foreground">
              {field.label}
            </label>
            <NativeSelect
              id={id}
              name={field.name}
              defaultValue={field.value ?? ""}
              className="w-full sm:w-auto sm:min-w-40"
            >
              {field.options.map((option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        );
      })}
      <div className="col-span-2 flex flex-wrap gap-2 [&>*]:flex-1 max-sm:[&>*]:min-h-11 sm:[&>*]:flex-none">
        <Button type="submit" variant="secondary">
          {t("filterApply")}
        </Button>
        {active ? (
          <Button
            variant="ghost"
            nativeButton={false}
            render={<Link href={clearHref} />}
          >
            <X />
            {t("filterClear")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
