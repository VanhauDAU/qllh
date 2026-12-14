-- @rollback safe: Cột mới mặc định false, trigger xóa cờ ẩn khi bản cũ khôi phục buổi, projection cũ giữ nguyên.
ALTER TABLE "Lesson"
  ADD COLUMN "hiddenFromSchedule" boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT "lesson_hidden_only_when_cancelled"
    CHECK (NOT "hiddenFromSchedule" OR status = 'CANCELLED');

-- Giữ tương thích với bản web trước khi triển khai cuốn chiếu: lệnh khôi phục
-- cũ đổi trạng thái nhưng chưa biết tới cột hiển thị.
CREATE FUNCTION m03_reset_lesson_schedule_visibility()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  NEW."hiddenFromSchedule" := false;
  RETURN NEW;
END;
$$;

CREATE TRIGGER m03_reset_lesson_schedule_visibility
  BEFORE UPDATE OF status ON "Lesson"
  FOR EACH ROW WHEN (OLD."hiddenFromSchedule" AND NEW.status <> 'CANCELLED')
  EXECUTE FUNCTION m03_reset_lesson_schedule_visibility();

-- Dùng lại toàn bộ quyền đọc của member_lessons. Các màn hình hồ sơ tiếp tục
-- gọi projection gốc, còn lịch chỉ lấy các buổi đang được hiển thị.
CREATE FUNCTION member_schedule_lessons(p_from timestamptz, p_to timestamptz)
RETURNS TABLE (
  id text, code text, "workspaceId" text, "classId" text, "membershipId" text,
  "membershipStatus" "MembershipStatus", title text, "startsAt" timestamptz, "endsAt" timestamptz,
  timezone text, mode "LessonMode", location text, "hasMeetingLink" boolean,
  kind "LessonKind", status "LessonStatus", "cancelReason" text, version integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m.*
  FROM public.member_lessons(p_from, p_to) m
  JOIN public."Lesson" l ON l."workspaceId" = m."workspaceId" AND l.id = m.id
  WHERE NOT l."hiddenFromSchedule"
  ORDER BY m."startsAt", m.id
$$;
REVOKE ALL ON FUNCTION member_schedule_lessons(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION member_schedule_lessons(timestamptz, timestamptz) TO qllh_app;
