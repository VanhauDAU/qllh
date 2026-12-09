-- M02 admissions: tra cứu workspace theo slug công khai cho khách xem đơn
-- (Q08: email + mã DK). Chỉ trả id của workspace ACTIVE; dữ liệu đơn vẫn đọc
-- trong ngữ cảnh PUBLIC_ADMISSION/APPLICANT dưới RLS.
CREATE OR REPLACE FUNCTION m02_workspace_by_slug(p_slug text)
RETURNS TABLE ("workspaceId" text, "name" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT w.id, w.name FROM "Workspace" w
  WHERE w.slug = lower(p_slug) AND w.status = 'ACTIVE'
$$;
REVOKE ALL ON FUNCTION m02_workspace_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m02_workspace_by_slug(text) TO qllh_app;

-- Người nộp đã xác thực bằng liên kết email cần đọc tên khóa của lớp mình.
CREATE POLICY "course_applicant_read" ON "Course" FOR SELECT
USING (current_setting('app.actor_role', true) = 'APPLICANT'
  AND "workspaceId" = current_setting('app.workspace_id', true));

-- Học viên đọc tên workspace của lớp/lời mời/đơn của chính mình. Các truy vấn
-- con tự chịu RLS của học viên nên chỉ thấy hàng của mình.
CREATE POLICY "workspace_student_related_read" ON "Workspace" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT' AND (
  id IN (SELECT ws."workspaceId" FROM "WorkspaceStudent" ws)
  OR id IN (SELECT i."workspaceId" FROM "Invitation" i)
  OR id IN (SELECT a."workspaceId" FROM "Application" a)));

-- Học viên đọc cấu hình form của đơn mình (hiển thị trường bổ sung).
CREATE POLICY "form_version_student_read" ON "AdmissionFormVersion" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT'
  AND id IN (SELECT a."formVersionId" FROM "Application" a));
