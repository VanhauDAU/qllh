-- @rollback unsafe: mã cũ có thể hiện lại bài đã vào Thùng rác ở cổng giáo viên và xóa bài nháp theo luồng cũ.
ALTER TABLE "Assignment" ADD COLUMN "trashedAt" timestamptz;
CREATE INDEX "Assignment_workspaceId_trashedAt_idx" ON "Assignment" ("workspaceId", "trashedAt" DESC, id DESC)
  WHERE "trashedAt" IS NOT NULL;

-- Xóa cả hai đầu của các vòng tham chiếu trong cùng lệnh purge. Các thao tác
-- khác vẫn kiểm khóa ngoại ngay, và vẫn dùng trigger bất biến hiện có.
ALTER TABLE "Assignment" DROP CONSTRAINT "Assignment_workspaceId_draftRevisionId_fkey",
  ADD CONSTRAINT "Assignment_workspaceId_draftRevisionId_fkey" FOREIGN KEY ("workspaceId", "draftRevisionId")
    REFERENCES "AssignmentRevision"("workspaceId", id) ON DELETE NO ACTION ON UPDATE CASCADE DEFERRABLE;
ALTER TABLE "Assignment" DROP CONSTRAINT "Assignment_workspaceId_currentRevisionId_fkey",
  ADD CONSTRAINT "Assignment_workspaceId_currentRevisionId_fkey" FOREIGN KEY ("workspaceId", "currentRevisionId")
    REFERENCES "AssignmentRevision"("workspaceId", id) ON DELETE NO ACTION ON UPDATE CASCADE DEFERRABLE;
ALTER TABLE "SubmissionAttempt" DROP CONSTRAINT "SubmissionAttempt_workspaceId_resubmitRequestId_fkey",
  ADD CONSTRAINT "SubmissionAttempt_workspaceId_resubmitRequestId_fkey" FOREIGN KEY ("workspaceId", "resubmitRequestId")
    REFERENCES "ResubmitRequest"("workspaceId", id) ON DELETE NO ACTION ON UPDATE CASCADE DEFERRABLE;

-- Chỉ bỏ qua khóa bất biến khi xóa hàng thuộc đúng bài đang purge.
CREATE FUNCTION m05_purge_matches(p_table text, p_row jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public AS $$
DECLARE
  v_purge_id text := NULLIF(current_setting('app.m05_purge_assignment', true), '');
  v_workspace text := p_row->>'workspaceId';
  v_assignment_id text;
BEGIN
  IF v_purge_id IS NULL OR current_setting('app.actor_role', true) IS DISTINCT FROM 'TEACHER'
    OR v_workspace IS DISTINCT FROM current_setting('app.workspace_id', true) THEN
    RETURN false;
  END IF;
  CASE p_table
    WHEN 'Assignment' THEN
      v_assignment_id := p_row->>'id';
    WHEN 'AssignmentRevision' THEN
      v_assignment_id := p_row->>'assignmentId';
    WHEN 'AssignmentAttachment' THEN
      SELECT r."assignmentId" INTO v_assignment_id FROM "AssignmentRevision" r
      WHERE r."workspaceId" = v_workspace AND r.id = p_row->>'revisionId';
    WHEN 'SubmissionAttempt' THEN
      SELECT r."assignmentId" INTO v_assignment_id FROM "AssignmentRevision" r
      WHERE r."workspaceId" = v_workspace AND r.id = p_row->>'revisionId';
    WHEN 'SubmissionFile', 'GradeRevision', 'GradeAttachment' THEN
      SELECT r."assignmentId" INTO v_assignment_id
      FROM "SubmissionAttempt" t
      JOIN "AssignmentRevision" r ON r."workspaceId" = t."workspaceId" AND r.id = t."revisionId"
      WHERE t."workspaceId" = v_workspace
        AND t.id = CASE WHEN p_table <> 'GradeAttachment' THEN p_row->>'attemptId'
          ELSE (SELECT g."attemptId" FROM "GradeRevision" g
            WHERE g."workspaceId" = v_workspace AND g.id = p_row->>'gradeRevisionId') END;
    ELSE RETURN false;
  END CASE;
  RETURN v_assignment_id = v_purge_id AND EXISTS (
    SELECT 1 FROM "Assignment" a
    WHERE a."workspaceId" = v_workspace AND a.id = v_purge_id AND a."trashedAt" IS NOT NULL
  );
END $$;

REVOKE ALL ON FUNCTION m05_purge_matches(text, jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION m05_guard_state() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' AND m05_purge_matches(TG_TABLE_NAME, to_jsonb(OLD)) THEN
    RETURN OLD;
  END IF;
  IF TG_TABLE_NAME = 'Assignment' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'M05_FROZEN Assignment' USING ERRCODE = '23514';
    END IF;
    IF NEW."status" <> OLD."status" AND NOT (
      (OLD."status" = 'DRAFT' AND NEW."status" = 'PUBLISHED')
      OR (OLD."status" = 'PUBLISHED' AND NEW."status" IN ('CLOSED', 'WITHDRAWN'))
      OR (OLD."status" = 'CLOSED' AND NEW."status" IN ('PUBLISHED', 'WITHDRAWN'))) THEN
      RAISE EXCEPTION 'M05_STATE Assignment % -> %', OLD."status", NEW."status" USING ERRCODE = '23514';
    END IF;
    IF OLD."status" <> 'DRAFT' AND NEW."scope" <> OLD."scope" THEN
      RAISE EXCEPTION 'M05_FROZEN Assignment.scope' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'AssignmentRevision' THEN
    IF OLD."publishedAt" IS NOT NULL THEN RAISE EXCEPTION 'M05_FROZEN AssignmentRevision' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME IN ('GradeRevision', 'FinalEvaluation') THEN
    IF OLD."state" = 'RETURNED' THEN RAISE EXCEPTION 'M05_FROZEN %', TG_TABLE_NAME USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'SubmissionAttempt' THEN
    IF TG_OP = 'DELETE' THEN
      IF OLD."state" <> 'DRAFT' THEN RAISE EXCEPTION 'M05_FROZEN SubmissionAttempt' USING ERRCODE = '23514'; END IF;
      RETURN OLD;
    END IF;
    IF NEW."state" <> OLD."state" AND NOT (
      (OLD."state" = 'DRAFT' AND NEW."state" = 'SUBMITTED')
      OR (OLD."state" = 'SUBMITTED' AND NEW."state" IN ('SUPERSEDED', 'RETAINED'))) THEN
      RAISE EXCEPTION 'M05_STATE SubmissionAttempt % -> %', OLD."state", NEW."state" USING ERRCODE = '23514';
    END IF;
    IF OLD."state" <> 'DRAFT' AND (NEW."text", NEW."links", NEW."revisionId", NEW."late", NEW."resubmitRequestId")
       IS DISTINCT FROM (OLD."text", OLD."links", OLD."revisionId", OLD."late", OLD."resubmitRequestId") THEN
      RAISE EXCEPTION 'M05_FROZEN SubmissionAttempt' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'ResubmitRequest' THEN
    IF OLD."status" <> 'OPEN' THEN RAISE EXCEPTION 'M05_STATE ResubmitRequest' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'GradeDispute' THEN
    IF OLD."status" <> 'PENDING' THEN RAISE EXCEPTION 'M05_STATE GradeDispute' USING ERRCODE = '23514'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION m05_guard_children() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_row jsonb := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  v_frozen boolean;
BEGIN
  IF TG_OP = 'DELETE' AND m05_purge_matches(TG_TABLE_NAME, v_row) THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND (to_jsonb(OLD) - 'position' - 'caption') <> (to_jsonb(NEW) - 'position' - 'caption') THEN
    RAISE EXCEPTION 'M05_FROZEN %', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME = 'AssignmentAttachment' THEN
    SELECT r."publishedAt" IS NOT NULL INTO v_frozen FROM "AssignmentRevision" r WHERE r.id = v_row->>'revisionId';
  ELSIF TG_TABLE_NAME = 'SubmissionFile' THEN
    SELECT a."state" <> 'DRAFT' INTO v_frozen FROM "SubmissionAttempt" a WHERE a.id = v_row->>'attemptId';
  ELSE
    SELECT g."state" <> 'DRAFT' INTO v_frozen FROM "GradeRevision" g WHERE g.id = v_row->>'gradeRevisionId';
  END IF;
  IF v_frozen THEN RAISE EXCEPTION 'M05_FROZEN %', TG_TABLE_NAME USING ERRCODE = '23514'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION m05_member_targets(p_membership_id text)
RETURNS TABLE ("membershipId" text, "classId" text, "membershipStatus" "MembershipStatus", "classStatus" "ClassStatus",
  "targetId" text, "assignmentId" text, "submissionId" text, "contentReadable" boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT sc."membershipId", sc."classId", sc."membershipStatus", sc."classStatus", t.id, a.id, s.id,
    sc.mode = 'FULL' AND a.status IN ('PUBLISHED', 'CLOSED')
  FROM m05_member_scope(p_membership_id) sc
  JOIN "AssignmentTarget" t ON t."membershipId" = sc."membershipId" AND t."revokedAt" IS NULL
  JOIN "Assignment" a ON a.id = t."assignmentId" AND a.status <> 'DRAFT' AND a."trashedAt" IS NULL
  LEFT JOIN "Submission" s ON s."targetId" = t.id
  WHERE s."currentAttemptId" IS NOT NULL OR (a.status <> 'WITHDRAWN' AND sc.mode IN ('FULL', 'RESULTS'))
$$;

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
  WHERE t."assignmentId" = p_assignment_id AND t."membershipId" = v_member AND a.status <> 'DRAFT' AND a."trashedAt" IS NULL;
  IF v_target IS NULL THEN RETURN; END IF;
  -- Trước mọi hàng khác: coordinator M02 giữ Workspace FOR UPDATE rồi mới khóa lớp/membership.
  PERFORM 1 FROM "Workspace" w WHERE w.id = current_setting('app.workspace_id', true) FOR KEY SHARE;
  PERFORM 1 FROM "Membership" m WHERE m.id = v_member FOR SHARE;
  PERFORM 1 FROM "Assignment" a WHERE a.id = p_assignment_id AND a."trashedAt" IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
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

CREATE OR REPLACE FUNCTION m05_assign_on_activation(p_membership_id text, p_source "TargetSource")
RETURNS TABLE ("targetId" text, "assignmentId" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
BEGIN
  IF COALESCE(current_setting('app.actor_role', true), '') NOT IN ('TEACHER', 'SYSTEM', 'INVITATION_ACCEPT')
     OR p_source NOT IN ('JOINED', 'RETURNED') THEN
    RAISE EXCEPTION 'M05_NOT_ALLOWED' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  INSERT INTO "AssignmentTarget" (id, "workspaceId", "assignmentId", "membershipId", source, "assignedAt", "updatedAt")
  SELECT gen_random_uuid()::text, a."workspaceId", a.id, m.id, p_source, clock_timestamp(), now()
  FROM "Membership" m JOIN "Assignment" a ON a."workspaceId" = m."workspaceId" AND a."classId" = m."classId"
  WHERE m.id = p_membership_id AND m.status = 'ACTIVE' AND m."workspaceId" = current_setting('app.workspace_id', true)
    AND a."trashedAt" IS NULL AND a.scope = 'CLASS' AND a.status = 'PUBLISHED' AND (a."dueAt" IS NULL OR a."dueAt" > clock_timestamp())
  ON CONFLICT ("workspaceId", "assignmentId", "membershipId") DO NOTHING
  RETURNING id, "assignmentId";
END $$;

CREATE OR REPLACE FUNCTION m05_member_open_dispute(p_id text, p_grade_id text, p_body text, p_window_days integer)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_grade "GradeRevision"%ROWTYPE;
BEGIN
  IF NOT m03_member_ok() THEN RETURN 'NOT_FOUND'; END IF;
  PERFORM 1 FROM "Workspace" w WHERE w.id = current_setting('app.workspace_id', true) FOR KEY SHARE;
  SELECT g.* INTO v_grade FROM member_results(current_setting('app.membership_id', true), NULL) r
  JOIN "GradeRevision" g ON g.id = r."gradeId"
  JOIN "SubmissionAttempt" t ON t.id = g."attemptId"
  JOIN "AssignmentRevision" rev ON rev.id = t."revisionId"
  JOIN "Assignment" a ON a.id = rev."assignmentId"
  WHERE r."gradeId" = p_grade_id AND a."trashedAt" IS NULL
  FOR SHARE OF a;
  IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
  IF p_window_days <= 0 OR clock_timestamp() > v_grade."returnedAt" + make_interval(days => p_window_days) THEN
    RETURN 'WINDOW_CLOSED';
  END IF;
  INSERT INTO "GradeDispute" (id, "workspaceId", "gradeRevisionId", "requestedById", body, "updatedAt")
  VALUES (p_id, v_grade."workspaceId", v_grade.id, current_setting('app.user_id', true), p_body, now())
  ON CONFLICT ("workspaceId", "gradeRevisionId") WHERE status = 'PENDING' DO NOTHING;
  RETURN CASE WHEN FOUND THEN 'OK' ELSE 'EXISTS' END;
END $$;

CREATE OR REPLACE FUNCTION m05_member_withdraw_dispute(p_dispute_id text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_status "GradeDisputeStatus";
  v_assignment_id text;
BEGIN
  SELECT a."assignmentId" INTO v_assignment_id FROM "GradeDispute" d
  JOIN "GradeRevision" g ON g.id = d."gradeRevisionId" JOIN "SubmissionAttempt" t ON t.id = g."attemptId"
  JOIN "Submission" s ON s.id = t."submissionId" JOIN "AssignmentTarget" a ON a.id = s."targetId"
  WHERE d.id = p_dispute_id AND m03_member_ok() AND a."membershipId" = current_setting('app.membership_id', true);
  IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
  PERFORM 1 FROM "Workspace" w WHERE w.id = current_setting('app.workspace_id', true) FOR KEY SHARE;
  PERFORM 1 FROM "Assignment" a WHERE a.id = v_assignment_id AND a."trashedAt" IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
  SELECT d.status INTO v_status FROM "GradeDispute" d WHERE d.id = p_dispute_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
  IF v_status <> 'PENDING' THEN RETURN 'NOT_PENDING'; END IF;
  UPDATE "GradeDispute" d SET status = 'WITHDRAWN', "resolvedAt" = clock_timestamp(), version = d.version + 1, "updatedAt" = now()
  WHERE d.id = p_dispute_id;
  RETURN 'OK';
END $$;

-- Chủ bảng xóa cả nháp bài nộp dưới một khóa bài mà không trả dữ liệu riêng của
-- học viên về ứng dụng. Tệp không còn tham chiếu do worker M04/M05 dọn.
CREATE FUNCTION m05_purge_assignment(p_assignment_id text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_workspace text := NULLIF(current_setting('app.workspace_id', true), '');
  v_targets text[];
  v_submissions text[];
  v_attempts text[];
  v_grades text[];
  v_revisions text[];
BEGIN
  IF current_setting('app.actor_role', true) IS DISTINCT FROM 'TEACHER' OR v_workspace IS NULL THEN
    RAISE EXCEPTION 'M05_NOT_ALLOWED' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM "Workspace" w WHERE w.id = v_workspace AND w.status = 'ACTIVE'
    AND w."ownerId" = current_setting('app.user_id', true) FOR KEY SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'M05_NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM "Assignment" a WHERE a."workspaceId" = v_workspace AND a.id = p_assignment_id
    AND a."trashedAt" IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  PERFORM set_config('app.m05_purge_assignment', p_assignment_id, true);
  SET CONSTRAINTS "Assignment_workspaceId_draftRevisionId_fkey",
    "Assignment_workspaceId_currentRevisionId_fkey", "SubmissionAttempt_workspaceId_resubmitRequestId_fkey" DEFERRED;

  SELECT ARRAY(SELECT id FROM "AssignmentTarget" WHERE "workspaceId" = v_workspace AND "assignmentId" = p_assignment_id) INTO v_targets;
  SELECT ARRAY(SELECT id FROM "Submission" WHERE "workspaceId" = v_workspace AND "targetId" = ANY(v_targets)) INTO v_submissions;
  SELECT ARRAY(SELECT id FROM "SubmissionAttempt" WHERE "workspaceId" = v_workspace AND "submissionId" = ANY(v_submissions)) INTO v_attempts;
  SELECT ARRAY(SELECT id FROM "GradeRevision" WHERE "workspaceId" = v_workspace AND "attemptId" = ANY(v_attempts)) INTO v_grades;
  SELECT ARRAY(SELECT id FROM "AssignmentRevision" WHERE "workspaceId" = v_workspace AND "assignmentId" = p_assignment_id) INTO v_revisions;

  DELETE FROM "GradeDispute" WHERE "workspaceId" = v_workspace AND "gradeRevisionId" = ANY(v_grades);
  DELETE FROM "GradeAttachment" WHERE "workspaceId" = v_workspace AND "gradeRevisionId" = ANY(v_grades);
  DELETE FROM "GradeRevision" WHERE "workspaceId" = v_workspace AND id = ANY(v_grades);
  DELETE FROM "GradePrivateNote" WHERE "workspaceId" = v_workspace AND "attemptId" = ANY(v_attempts);
  DELETE FROM "SubmissionFile" WHERE "workspaceId" = v_workspace AND "attemptId" = ANY(v_attempts);
  UPDATE "Submission" SET "draftAttemptId" = NULL, "currentAttemptId" = NULL
    WHERE "workspaceId" = v_workspace AND id = ANY(v_submissions);
  DELETE FROM "AssignmentDueChange" WHERE "workspaceId" = v_workspace AND "assignmentId" = p_assignment_id;
  DELETE FROM "ResubmitRequest" WHERE "workspaceId" = v_workspace AND "targetId" = ANY(v_targets);
  DELETE FROM "SubmissionAttempt" WHERE "workspaceId" = v_workspace AND id = ANY(v_attempts);
  DELETE FROM "Submission" WHERE "workspaceId" = v_workspace AND id = ANY(v_submissions);
  DELETE FROM "AssignmentTarget" WHERE "workspaceId" = v_workspace AND id = ANY(v_targets);
  DELETE FROM "AssignmentAttachment" WHERE "workspaceId" = v_workspace AND "revisionId" = ANY(v_revisions);
  DELETE FROM "AssignmentRevision" WHERE "workspaceId" = v_workspace AND id = ANY(v_revisions);
  DELETE FROM "Assignment" WHERE "workspaceId" = v_workspace AND id = p_assignment_id;

  SET CONSTRAINTS "Assignment_workspaceId_draftRevisionId_fkey",
    "Assignment_workspaceId_currentRevisionId_fkey", "SubmissionAttempt_workspaceId_resubmitRequestId_fkey" IMMEDIATE;
  PERFORM set_config('app.m05_purge_assignment', '', true);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION m05_purge_assignment(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m05_purge_assignment(text) TO qllh_app;
