-- Lịch dự kiến: giờ bắt đầu riêng cho từng ngày học (M02 Q16, chủ dự án duyệt
-- 10/12/2026). { "<thứ 0–6>": "HH:MM" }; thứ không có trong object dùng
-- "plannedStartTime". Thời lượng chung = plannedEndTime − plannedStartTime.
ALTER TABLE "Classroom"
  ADD COLUMN "plannedDayTimes" JSONB,
  ADD CONSTRAINT "class_planned_day_times" CHECK (
    "plannedDayTimes" IS NULL OR jsonb_typeof("plannedDayTimes") = 'object'
  );
