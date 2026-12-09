import { getTranslations } from "next-intl/server";
import { HolidaysEditor } from "@/features/m03/schedule/holidays-editor";
import { DataPanel } from "../shared/data-panel";
import { PageHeader } from "../shared/page-header";

/**
 * Ngày nghỉ hệ thống (Q08, SCHEDULE-014): Admin nhập tay, áp dụng cho mọi
 * workspace khi tạo lịch lặp và được đánh dấu trên lịch giáo viên.
 */
export async function HolidaysScreen() {
  const t = await getTranslations();
  return (
    <>
      <PageHeader
        title={t("navHolidays")}
        description={t("m03ScheduleHolidaysAdminHint")}
      />
      <DataPanel title={t("m03ScheduleHolidaysAdminTitle")}>
        <div className="p-4">
          <HolidaysEditor
            endpoint="/api/m03/admin/holidays"
            listClassName="max-h-[28rem]"
          />
        </div>
      </DataPanel>
    </>
  );
}
