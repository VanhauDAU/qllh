-- M03 lịch học (SCHEDULE-022): số học viên của lớp bị trùng giờ với buổi đã công
-- bố ở lớp khác, kể cả lớp thuộc workspace khác. Giáo viên không đọc được
-- workspace khác qua RLS nên đếm bằng hàm SECURITY DEFINER; hàm chỉ trả SỐ
-- người theo từng khoảng, không trả lớp/giáo viên/tên học viên.
CREATE OR REPLACE FUNCTION teacher_student_conflicts(p_class_id text, p_starts timestamptz[], p_ends timestamptz[])
RETURNS TABLE (idx integer, students integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH me AS (
    SELECT c.id FROM "Classroom" c
    WHERE c.id = p_class_id
      AND current_setting('app.actor_role', true) = 'TEACHER'
      AND c."workspaceId" = current_setting('app.workspace_id', true)
  ),
  people AS (
    SELECT DISTINCT ws."userId" FROM "Membership" m
    JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
    WHERE m."classId" IN (SELECT id FROM me) AND m.status = 'ACTIVE' AND ws."userId" IS NOT NULL
  ),
  ranges AS (
    SELECT r.s, r.e, r.i::integer AS i
    FROM unnest(p_starts, p_ends) WITH ORDINALITY AS r(s, e, i)
    WHERE cardinality(p_starts) <= 500
  )
  SELECT ranges.i, count(DISTINCT people."userId")::integer
  FROM ranges
  JOIN "Lesson" l ON l.status = 'SCHEDULED' AND l."classId" <> p_class_id
    AND tstzrange(l."startsAt", l."endsAt", '[)') && tstzrange(ranges.s, ranges.e, '[)')
  JOIN "Membership" m2 ON m2."classId" = l."classId" AND m2.status = 'ACTIVE'
  JOIN "WorkspaceStudent" ws2 ON ws2.id = m2."studentId"
  JOIN people ON people."userId" = ws2."userId"
  GROUP BY ranges.i
$$;

REVOKE ALL ON FUNCTION teacher_student_conflicts(text, timestamptz[], timestamptz[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION teacher_student_conflicts(text, timestamptz[], timestamptz[]) TO qllh_app;
