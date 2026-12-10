-- Lịch liên tục (M02 Q16): ghi mốc "đã sinh tới ngày nào" cho từng chuỗi.
-- Trước đây job lấy ngày của buổi muộn nhất làm mốc; khi buổi đó bị dời giờ
-- (sửa riêng một buổi vẫn giữ recurrenceId) job sinh trùng ngày gốc hoặc bỏ
-- sót các ngày nằm giữa.
ALTER TABLE "Recurrence" ADD COLUMN "generatedThrough" DATE;

-- Chuỗi đã có: lấy đúng mốc job đang dùng (ngày địa phương muộn nhất của các
-- buổi trong chuỗi) để hành vi không đổi với dữ liệu cũ.
UPDATE "Recurrence" r
SET "generatedThrough" = sub.last_date
FROM (
  SELECT l."workspaceId", l."recurrenceId",
         MAX((l."localOrigin" ->> 'localDate')::date) AS last_date
  FROM "Lesson" l
  WHERE l."recurrenceId" IS NOT NULL
  GROUP BY l."workspaceId", l."recurrenceId"
) sub
WHERE r."workspaceId" = sub."workspaceId" AND r.id = sub."recurrenceId";

-- Chuỗi tách ra khi đổi giờ cả chuỗi chỉ nhận các buổi đổi giờ; buổi của khung
-- khác vẫn nằm ở chuỗi gốc. Chuỗi tách kế thừa mốc của chuỗi gốc để không sinh
-- lại các ngày chuỗi gốc đã sinh.
UPDATE "Recurrence" r
SET "generatedThrough" = GREATEST(r."generatedThrough", p."generatedThrough")
FROM "Recurrence" p
WHERE r."splitFromId" IS NOT NULL
  AND p."workspaceId" = r."workspaceId"
  AND p.id = r."splitFromId"
  AND p."generatedThrough" IS NOT NULL;
