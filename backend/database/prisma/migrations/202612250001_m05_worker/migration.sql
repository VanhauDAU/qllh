-- @rollback safe: thêm cột cho phép rỗng, policy và hàm; bản trước bỏ qua được.
--
-- M05-05/06: hẹn đăng thất bại, gộp thông báo học viên nộp bài, dọn tệp thừa, đếm lượt tự thay.

-- Hẹn công bố không thành: giữ tới khi giáo viên hẹn lại hoặc công bố (Việc cần làm, 12.1).
ALTER TABLE "Assignment" ADD COLUMN "publishFailedAt" TIMESTAMPTZ;

-- Gộp "học viên nộp bài" theo bài trong 10 phút (12.7): worker tăng số trên thông báo
-- đã có. Chỉ loại này; mọi thông báo khác worker vẫn chỉ được thêm.
CREATE POLICY "notification_system_group_read" ON "Notification" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND "workspaceId" = current_setting('app.workspace_id', true)
  AND "kind" = 'submission_received');
CREATE POLICY "notification_system_group" ON "Notification" FOR UPDATE
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND "workspaceId" = current_setting('app.workspace_id', true)
  AND "kind" = 'submission_received')
WITH CHECK (current_setting('app.actor_role', true) = 'SYSTEM' AND "workspaceId" = current_setting('app.workspace_id', true)
  AND "kind" = 'submission_received');

-- Tệp không còn ai dùng (R-09, STORAGE-040): tệp bài nộp chỉ còn ở lần đã bị thay và lần đó
-- không có bản chấm; tệp đã gỡ khỏi nháp; tệp chữa đã gỡ khỏi bản chấm. Worker không đọc
-- được bản chấm nên phép kiểm nằm trong hàm. Một tệp đã hết dùng không quay lại được:
-- nháp mới chỉ chép tệp từ lần đang hiệu lực, nên không cần khóa giữa lúc tìm và lúc đánh dấu.
-- p_target_id NULL = cả workspace.
CREATE OR REPLACE FUNCTION m05_unused_files(p_target_id text)
RETURNS TABLE ("assetId" text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE v_workspace text := NULLIF(current_setting('app.workspace_id', true), '');
BEGIN
  IF COALESCE(current_setting('app.actor_role', true), '') <> 'SYSTEM' OR v_workspace IS NULL THEN
    RAISE EXCEPTION 'M05_NOT_ALLOWED' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT m.id FROM "MediaAsset" m
  WHERE m."workspaceId" = v_workspace AND m.status = 'READY' AND (
    (m.purpose = 'SUBMISSION_FILE' AND NOT EXISTS (
      SELECT 1 FROM "SubmissionFile" f JOIN "SubmissionAttempt" t ON t.id = f."attemptId"
      WHERE f."assetId" = m.id AND (t.state <> 'SUPERSEDED'
        OR EXISTS (SELECT 1 FROM "GradeRevision" g WHERE g."attemptId" = t.id))))
    OR (p_target_id IS NULL AND m.purpose = 'GRADE_FILE'
      AND NOT EXISTS (SELECT 1 FROM "GradeAttachment" x WHERE x."assetId" = m.id)))
  AND (p_target_id IS NULL OR EXISTS (
    SELECT 1 FROM "SubmissionFile" f JOIN "SubmissionAttempt" t ON t.id = f."attemptId"
    JOIN "Submission" s ON s.id = t."submissionId" WHERE f."assetId" = m.id AND s."targetId" = p_target_id));
END $$;
REVOKE ALL ON FUNCTION m05_unused_files(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m05_unused_files(text) TO qllh_app;

CREATE OR REPLACE FUNCTION m05_member_submit(p_attempt_id text, p_expected_version integer, p_late boolean)
RETURNS TABLE ("submittedAt" timestamptz, "replacedAttemptId" text, "resubmitRequestId" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE
  v_submission "Submission"%ROWTYPE;
  v_attempt "SubmissionAttempt"%ROWTYPE;
  v_current "SubmissionAttempt"%ROWTYPE;
  v_assignment "Assignment"%ROWTYPE;
  v_request text;
  v_replaced text;
  v_now timestamptz;
BEGIN
  SELECT s.* INTO v_submission FROM "Submission" s WHERE s.id = m05_member_draft(p_attempt_id) FOR UPDATE;
  IF NOT FOUND OR v_submission."draftAttemptId" IS DISTINCT FROM p_attempt_id THEN
    RAISE EXCEPTION 'M05_NOT_FOUND' USING ERRCODE = '23514';
  END IF;
  SELECT t.* INTO v_attempt FROM "SubmissionAttempt" t WHERE t.id = p_attempt_id;
  IF v_attempt.version <> p_expected_version THEN RAISE EXCEPTION 'M05_DRAFT_STALE' USING ERRCODE = '23514'; END IF;
  SELECT a.* INTO v_assignment FROM "Assignment" a JOIN "AssignmentTarget" g ON g."assignmentId" = a.id
  WHERE g.id = v_submission."targetId";
  IF v_assignment.status <> 'PUBLISHED' THEN RAISE EXCEPTION 'M05_NOT_OPEN' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM "SubmissionFile" f JOIN "MediaAsset" m ON m.id = f."assetId"
             WHERE f."attemptId" = p_attempt_id AND m.status <> 'READY') THEN
    RAISE EXCEPTION 'M05_FILE_NOT_READY' USING ERRCODE = '23514';
  END IF;
  IF btrim(v_attempt.text, E' \n\t') = '' AND jsonb_array_length(v_attempt.links) = 0
     AND NOT EXISTS (SELECT 1 FROM "SubmissionFile" f WHERE f."attemptId" = p_attempt_id) THEN
    RAISE EXCEPTION 'M05_EMPTY' USING ERRCODE = '23514';
  END IF;

  v_now := clock_timestamp();
  SELECT q.id INTO v_request FROM "ResubmitRequest" q WHERE q."targetId" = v_submission."targetId" AND q.status = 'OPEN' FOR UPDATE;
  IF v_submission."currentAttemptId" IS NOT NULL THEN
    SELECT t.* INTO v_current FROM "SubmissionAttempt" t WHERE t.id = v_submission."currentAttemptId";
    IF v_request IS NULL AND EXISTS (
      SELECT 1 FROM "GradeRevision" g WHERE g."attemptId" = v_current.id AND g.state = 'RETURNED') THEN
      RAISE EXCEPTION 'M05_RETURNED' USING ERRCODE = '23514';
    END IF;
    -- Không có yêu cầu nộp lại đang mở = tự thay bài (cùng quy tắc với canSubmit), kể cả khi lần
    -- hiệu lực là RETAINED vì giáo viên đã hủy yêu cầu. RETAINED giữ nguyên trạng thái để còn lịch sử.
    IF v_request IS NULL THEN v_replaced := v_current.id; END IF;
    IF v_current.state = 'SUBMITTED' THEN
      UPDATE "SubmissionAttempt" t SET state = 'SUPERSEDED', "updatedAt" = v_now WHERE t.id = v_current.id;
    END IF;
  END IF;
  UPDATE "SubmissionAttempt" t SET state = 'SUBMITTED', "submittedAt" = v_now, late = p_late,
    "revisionId" = v_assignment."currentRevisionId", "resubmitRequestId" = v_request,
    version = t.version + 1, "updatedAt" = v_now
  WHERE t.id = p_attempt_id;
  IF v_request IS NOT NULL THEN
    UPDATE "ResubmitRequest" q SET status = 'FULFILLED', "resolvedAt" = v_now, "updatedAt" = v_now WHERE q.id = v_request;
  END IF;
  UPDATE "Submission" s SET "currentAttemptId" = p_attempt_id, "draftAttemptId" = NULL,
    "replacementCount" = s."replacementCount" + CASE WHEN v_replaced IS NULL THEN 0 ELSE 1 END,
    version = s.version + 1, "updatedAt" = v_now
  WHERE s.id = v_submission.id;
  RETURN QUERY SELECT v_now, v_replaced, v_request;
END $$;
