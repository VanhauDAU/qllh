-- Sửa nền M03: trigger m03_check_links chạy dưới RLS của người gọi. Khi học
-- viên (ngữ cảnh MEMBER) tạo AbsenceRequest, phép JOIN "Lesson"/"Membership"
-- trong trigger không thấy Lesson nên luôn báo M03_LINK_MISMATCH dù hợp lệ.
-- Tách phép kiểm tra cặp buổi/membership ra hàm SECURITY DEFINER với
-- search_path cố định (đọc qua policy *_owner_lookup đã có). Hàm chỉ trả
-- boolean cho đúng cặp id, không mở quyền đọc Lesson cho học viên.
CREATE OR REPLACE FUNCTION m03_lesson_member_linked(p_lesson_id text, p_membership_id text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT 1 FROM "Lesson" l JOIN "Membership" m ON m."classId" = l."classId"
    WHERE l.id = p_lesson_id AND m.id = p_membership_id
  )
$$;

REVOKE ALL ON FUNCTION m03_lesson_member_linked(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m03_lesson_member_linked(text, text) TO qllh_app;

CREATE OR REPLACE FUNCTION m03_check_links() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'Lesson' THEN
    IF NEW."recurrenceId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Recurrence" r WHERE r.id = NEW."recurrenceId" AND r."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH lesson.recurrence' USING ERRCODE = '23514';
    END IF;
    IF NEW."makeupForId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Lesson" l WHERE l.id = NEW."makeupForId" AND l."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH lesson.makeupFor' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Recurrence' THEN
    IF NEW."splitFromId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Recurrence" r WHERE r.id = NEW."splitFromId" AND r."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH recurrence.splitFrom' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME IN ('AttendanceRoster', 'AbsenceRequest') THEN
    IF NOT m03_lesson_member_linked(NEW."lessonId", NEW."membershipId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH %.membership', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Attendance' THEN
    IF NEW."absenceRequestId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "AttendanceRoster" r JOIN "AbsenceRequest" a
        ON a."lessonId" = r."lessonId" AND a."membershipId" = r."membershipId"
      WHERE r.id = NEW."rosterId" AND a.id = NEW."absenceRequestId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH attendance.absence' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'StudentNote' THEN
    IF NEW."classId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Membership" m WHERE m."classId" = NEW."classId" AND m."studentId" = NEW."studentId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH studentNote.class' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'MembershipChange' THEN
    IF NEW."correctsId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "MembershipChange" c WHERE c.id = NEW."correctsId" AND c."membershipId" = NEW."membershipId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH membershipChange.corrects' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END $$;
