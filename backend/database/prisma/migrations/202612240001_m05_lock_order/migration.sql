-- @rollback safe: chỉ thay thân hàm, chữ ký và kết quả giữ nguyên nên bản trước vẫn chạy.
--
-- Thứ tự khóa M05: Workspace (KEY SHARE) → Lớp/Membership → Bài → Đối tượng → Bài nộp.
-- Mọi INSERT của M05 đụng khóa ngoại tới Workspace (KEY SHARE); lấy khóa đó SAU khi đã
-- giữ Membership/Bài sẽ deadlock với vào lớp, tạm nghỉ, rời lớp, kết thúc lớp.

-- Hàm chạy bằng chủ bảng và Workspace bật FORCE RLS: khóa hàng cần quyền UPDATE.
DO $$ BEGIN
  EXECUTE format('CREATE POLICY "workspace_owner_lock" ON "Workspace" FOR UPDATE TO %I USING (true)', current_user);
END $$;

CREATE OR REPLACE FUNCTION m05_member_lock(p_assignment_id text)
RETURNS TABLE (
  "dbNow" timestamptz, "workspaceId" text, "workspaceStatus" "WorkspaceStatus", "classId" text, "classStatus" "ClassStatus",
  "membershipId" text, "membershipStatus" "MembershipStatus", "assignmentId" text, "assignmentStatus" "AssignmentStatus",
  "allowedForms" "SubmissionForm"[], "dueAt" timestamptz, "allowLate" boolean, "currentRevisionId" text,
  "targetId" text, "individualDueAt" timestamptz, "revokedAt" timestamptz,
  "resubmitRequestId" text, "resubmitDueAt" timestamptz,
  "submissionId" text, "replacementCount" integer, "draftAttemptId" text, "draftVersion" integer,
  "currentAttemptId" text, "currentReturned" boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE
  v_member text := NULLIF(current_setting('app.membership_id', true), '');
  v_target text;
BEGIN
  IF NOT m03_member_ok() THEN RETURN; END IF;
  SELECT t.id INTO v_target FROM "AssignmentTarget" t JOIN "Assignment" a ON a.id = t."assignmentId"
  WHERE t."assignmentId" = p_assignment_id AND t."membershipId" = v_member AND a.status <> 'DRAFT';
  IF v_target IS NULL THEN RETURN; END IF;
  -- Trước mọi hàng khác: coordinator M02 giữ Workspace FOR UPDATE rồi mới khóa lớp/membership.
  PERFORM 1 FROM "Workspace" w WHERE w.id = current_setting('app.workspace_id', true) FOR KEY SHARE;
  PERFORM 1 FROM "Membership" m WHERE m.id = v_member FOR SHARE;
  PERFORM 1 FROM "Assignment" a WHERE a.id = p_assignment_id FOR SHARE;
  -- FOR UPDATE trên target: hai lần mở bài đầu tiên cùng lúc chỉ tạo một Submission.
  PERFORM 1 FROM "AssignmentTarget" t WHERE t.id = v_target FOR UPDATE;
  PERFORM 1 FROM "Submission" s WHERE s."targetId" = v_target FOR UPDATE;
  RETURN QUERY
  SELECT clock_timestamp(), m."workspaceId", w.status, m."classId", c.status, m.id, m.status, a.id, a.status,
    a."allowedForms", a."dueAt", a."allowLate", a."currentRevisionId",
    t.id, t."individualDueAt", t."revokedAt", q.id, q."dueAt",
    s.id, COALESCE(s."replacementCount", 0), s."draftAttemptId", d.version, s."currentAttemptId",
    EXISTS (SELECT 1 FROM "GradeRevision" g WHERE g."attemptId" = s."currentAttemptId" AND g.state = 'RETURNED')
  FROM "AssignmentTarget" t
  JOIN "Assignment" a ON a.id = t."assignmentId"
  JOIN "Membership" m ON m.id = t."membershipId"
  JOIN "Classroom" c ON c.id = m."classId"
  JOIN "Workspace" w ON w.id = m."workspaceId"
  LEFT JOIN "ResubmitRequest" q ON q."targetId" = t.id AND q.status = 'OPEN'
  LEFT JOIN "Submission" s ON s."targetId" = t.id
  LEFT JOIN "SubmissionAttempt" d ON d.id = s."draftAttemptId"
  WHERE t.id = v_target;
END $$;
