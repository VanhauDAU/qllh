-- Lịch dự kiến của lớp: thứ học, giờ bắt đầu/kết thúc theo múi giờ lớp, số buổi.
-- plannedSessions là tổng số buổi dự kiến (kế hoạch giảng dạy), được lưu để M03 đối chiếu với
-- số buổi đã xếp lịch / hoàn thành / bị hủy / học bù. Lịch buổi học thật thuộc M03.
ALTER TABLE "Classroom"
  ADD COLUMN "plannedWeekdays" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN "plannedStartTime" VARCHAR(5),
  ADD COLUMN "plannedEndTime" VARCHAR(5),
  ADD COLUMN "plannedSessions" INTEGER;

ALTER TABLE "Classroom"
  ADD CONSTRAINT "Classroom_planned_weekdays_check"
    CHECK ("plannedWeekdays" <@ ARRAY[0, 1, 2, 3, 4, 5, 6] AND cardinality("plannedWeekdays") <= 7),
  ADD CONSTRAINT "Classroom_planned_time_check"
    CHECK (
      ("plannedStartTime" IS NULL AND "plannedEndTime" IS NULL)
      OR (
        "plannedStartTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "plannedEndTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "plannedEndTime" > "plannedStartTime"
      )
    ),
  ADD CONSTRAINT "Classroom_planned_sessions_check"
    CHECK ("plannedSessions" IS NULL OR "plannedSessions" BETWEEN 1 AND 500);
