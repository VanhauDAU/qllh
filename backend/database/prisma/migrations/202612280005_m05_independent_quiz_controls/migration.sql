-- @rollback safe: standalone quiz controls retain the normal M05 turn rules.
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
  v_rules jsonb;
  v_counted boolean;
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
  SELECT r.quiz->'assessment' INTO v_rules FROM "AssignmentRevision" r WHERE r.id = v_assignment."currentRevisionId";
  v_counted := v_rules->>'attempts' IS NOT NULL;
  IF v_counted AND (v_rules->>'attempts')::integer <= (
    SELECT count(*) FROM "SubmissionAttempt" t WHERE t."submissionId" = v_submission.id
      AND t.state <> 'DRAFT' AND t."resubmitRequestId" IS NULL
  ) AND NOT EXISTS (SELECT 1 FROM "ResubmitRequest" q WHERE q."targetId" = v_submission."targetId" AND q.status = 'OPEN') THEN
    RAISE EXCEPTION 'M05_DRAFT_STALE' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM "SubmissionFile" f JOIN "MediaAsset" m ON m.id = f."assetId"
             WHERE f."attemptId" = p_attempt_id AND m.status <> 'READY') THEN
    RAISE EXCEPTION 'M05_FILE_NOT_READY' USING ERRCODE = '23514';
  END IF;
  IF (v_rules IS NULL OR v_rules->>'minutes' IS NULL OR clock_timestamp() < v_attempt."createdAt" + make_interval(mins => (v_rules->>'minutes')::integer)) AND v_attempt."quizAnswers" = '{}'::jsonb AND btrim(v_attempt.text, E' \n\t') = '' AND jsonb_array_length(v_attempt.links) = 0
     AND NOT EXISTS (SELECT 1 FROM "SubmissionFile" f WHERE f."attemptId" = p_attempt_id) THEN
    RAISE EXCEPTION 'M05_EMPTY' USING ERRCODE = '23514';
  END IF;

  v_now := clock_timestamp();
  SELECT q.id INTO v_request FROM "ResubmitRequest" q WHERE q."targetId" = v_submission."targetId" AND q.status = 'OPEN' FOR UPDATE;
  IF v_submission."currentAttemptId" IS NOT NULL THEN
    SELECT t.* INTO v_current FROM "SubmissionAttempt" t WHERE t.id = v_submission."currentAttemptId";
    IF NOT v_counted AND v_request IS NULL AND EXISTS (
      SELECT 1 FROM "GradeRevision" g WHERE g."attemptId" = v_current.id AND g.state = 'RETURNED') THEN
      RAISE EXCEPTION 'M05_RETURNED' USING ERRCODE = '23514';
    END IF;
    -- Không có yêu cầu nộp lại đang mở = tự thay bài (cùng quy tắc với canSubmit), kể cả khi lần
    -- hiệu lực là RETAINED vì giáo viên đã hủy yêu cầu. RETAINED giữ nguyên trạng thái để còn lịch sử.
    IF NOT v_counted AND v_request IS NULL THEN v_replaced := v_current.id; END IF;
    IF v_current.state = 'SUBMITTED' THEN
      UPDATE "SubmissionAttempt" t SET state = CASE WHEN NOT v_counted THEN 'SUPERSEDED'::"AttemptStatus" ELSE 'RETAINED'::"AttemptStatus" END, "updatedAt" = v_now WHERE t.id = v_current.id;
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
