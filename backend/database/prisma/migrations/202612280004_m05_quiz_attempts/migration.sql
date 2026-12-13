-- @rollback safe: evidence columns and scoped quiz helpers are additive.
ALTER TABLE "SubmissionAttempt" ADD COLUMN "quizTabSwitches" integer NOT NULL DEFAULT 0,
  ADD COLUMN "quizLastTabAt" timestamptz;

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
  IF v_rules IS NOT NULL AND (v_rules->>'attempts')::integer <= (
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
    IF v_rules IS NULL AND v_request IS NULL AND EXISTS (
      SELECT 1 FROM "GradeRevision" g WHERE g."attemptId" = v_current.id AND g.state = 'RETURNED') THEN
      RAISE EXCEPTION 'M05_RETURNED' USING ERRCODE = '23514';
    END IF;
    -- Không có yêu cầu nộp lại đang mở = tự thay bài (cùng quy tắc với canSubmit), kể cả khi lần
    -- hiệu lực là RETAINED vì giáo viên đã hủy yêu cầu. RETAINED giữ nguyên trạng thái để còn lịch sử.
    IF v_rules IS NULL AND v_request IS NULL THEN v_replaced := v_current.id; END IF;
    IF v_current.state = 'SUBMITTED' THEN
      UPDATE "SubmissionAttempt" t SET state = CASE WHEN v_rules IS NULL THEN 'SUPERSEDED'::"AttemptStatus" ELSE 'RETAINED'::"AttemptStatus" END, "updatedAt" = v_now WHERE t.id = v_current.id;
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

CREATE FUNCTION m05_member_quiz_run(p_member text, p_assignment text)
RETURNS TABLE (settings jsonb, submitted integer, "expiresAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.quiz->'assessment', (
    SELECT count(*)::integer FROM "SubmissionAttempt" t
    WHERE t."submissionId" = s.id AND t.state <> 'DRAFT' AND t."resubmitRequestId" IS NULL
  ), d."createdAt" + make_interval(mins => (r.quiz->'assessment'->>'minutes')::integer)
  FROM member_assignment_detail(p_member, p_assignment) visible
  JOIN "AssignmentRevision" r ON r.id = visible."revisionId"
  JOIN m05_member_targets(p_member) m ON m."assignmentId" = p_assignment
  LEFT JOIN "Submission" s ON s.id = m."submissionId"
  LEFT JOIN "SubmissionAttempt" d ON d.id = s."draftAttemptId"
  WHERE visible."isCurrent" AND r.quiz ? 'assessment'
$$;

CREATE FUNCTION m05_member_quiz_tab_hidden(p_attempt text)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE "SubmissionAttempt" t SET "quizTabSwitches" = t."quizTabSwitches" + 1,
    "quizLastTabAt" = statement_timestamp()
  WHERE t.id = p_attempt AND t.state = 'DRAFT' AND t."submissionId" = m05_member_draft(p_attempt)
    AND t."quizTabSwitches" < 1000 AND (t."quizLastTabAt" IS NULL OR t."quizLastTabAt" < statement_timestamp() - interval '2 seconds')
$$;

CREATE OR REPLACE FUNCTION m05_official_grade_id(p_target_id text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT g.id FROM "Submission" s
  JOIN "AssignmentTarget" target ON target.id = s."targetId"
  JOIN "Assignment" a ON a.id = target."assignmentId"
  JOIN "AssignmentRevision" r ON r.id = a."currentRevisionId"
  JOIN "SubmissionAttempt" t ON t."submissionId" = s.id AND t.state IN ('SUBMITTED', 'RETAINED')
  JOIN LATERAL (
    SELECT g.id, g.score, g."maxScore" FROM "GradeRevision" g
    WHERE g."attemptId" = t.id AND g.state = 'RETURNED' ORDER BY g.number DESC LIMIT 1
  ) g ON true
  WHERE s."targetId" = p_target_id
  ORDER BY CASE WHEN r.quiz->'assessment'->>'result' = 'HIGHEST' THEN g.score / NULLIF(g."maxScore", 0) END DESC NULLS LAST,
    CASE WHEN r.quiz->'assessment'->>'result' = 'FIRST' THEN t.number END ASC NULLS LAST, t.number DESC LIMIT 1
$$;

REVOKE ALL ON FUNCTION m05_member_quiz_run(text,text), m05_member_quiz_tab_hidden(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m05_member_quiz_run(text,text), m05_member_quiz_tab_hidden(text) TO qllh_app;

CREATE OR REPLACE FUNCTION m05_quiz_auto_return(p_attempt text, p_grade text)
RETURNS TABLE ("gradeId" text, "targetId" text, "assignmentId" text, "classId" text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_workspace text := NULLIF(current_setting('app.workspace_id', true), '');
  v_assignment "Assignment"%ROWTYPE;
  v_target "AssignmentTarget"%ROWTYPE;
  v_submission "Submission"%ROWTYPE;
  v_attempt "SubmissionAttempt"%ROWTYPE;
  v_revision "AssignmentRevision"%ROWTYPE;
  v_marks jsonb;
  v_score numeric;
BEGIN
  IF current_setting('app.actor_role', true) IS DISTINCT FROM 'SYSTEM' OR v_workspace IS NULL THEN RETURN; END IF;
  SELECT t.* INTO v_attempt FROM "SubmissionAttempt" t WHERE t.id = p_attempt AND t."workspaceId" = v_workspace;
  IF NOT FOUND OR v_attempt."quizAutoScores" = '{}' THEN RETURN; END IF;
  PERFORM 1 FROM "Workspace" w WHERE w.id = v_workspace AND w.status = 'ACTIVE' FOR KEY SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT a.* INTO v_assignment FROM "Assignment" a
    JOIN "AssignmentTarget" g ON g."assignmentId" = a.id
    JOIN "Submission" s ON s."targetId" = g.id
    WHERE s.id = v_attempt."submissionId" AND a."workspaceId" = v_workspace FOR SHARE OF a;
  IF NOT FOUND OR v_assignment.status = 'WITHDRAWN' THEN RETURN; END IF;
  SELECT g.* INTO v_target FROM "AssignmentTarget" g JOIN "Submission" s ON s."targetId" = g.id
    WHERE s.id = v_attempt."submissionId" FOR UPDATE OF g;
  IF v_target."revokedAt" IS NOT NULL THEN RETURN; END IF;
  SELECT s.* INTO v_submission FROM "Submission" s WHERE s.id = v_attempt."submissionId" FOR UPDATE;
  SELECT r.* INTO v_revision FROM "AssignmentRevision" r WHERE r.id = v_attempt."revisionId";
  IF (v_submission."currentAttemptId" IS DISTINCT FROM p_attempt AND NOT (
    v_revision.quiz ? 'assessment' AND EXISTS (SELECT 1 FROM "SubmissionAttempt" t WHERE t.id = p_attempt AND t.state = 'RETAINED')
  )) OR EXISTS (
    SELECT 1 FROM "ResubmitRequest" q WHERE q."targetId" = v_target.id AND q.status = 'OPEN'
  ) OR EXISTS (SELECT 1 FROM "GradeRevision" g WHERE g."attemptId" = p_attempt) THEN RETURN; END IF;
  SELECT r.* INTO v_revision FROM "AssignmentRevision" r WHERE r.id = v_attempt."revisionId";
  IF v_revision.quiz->>'returnMode' IS DISTINCT FROM 'AUTO' OR EXISTS (
    SELECT 1 FROM jsonb_each(v_attempt."quizAutoScores") e WHERE jsonb_typeof(e.value) <> 'number'
  ) THEN RETURN; END IF;
  SELECT jsonb_object_agg(e.key, jsonb_build_object('points', e.value, 'feedback', '', 'reason', '')),
    sum((e.value #>> '{}')::numeric) / 100 INTO v_marks, v_score FROM jsonb_each(v_attempt."quizAutoScores") e;
  INSERT INTO "GradeRevision"(id, "workspaceId", "attemptId", number, state, mode, score, "maxScore",
    "graderId", "returnedAt", "updatedAt", "quizMarks", "returnSource")
  VALUES (p_grade, v_workspace, p_attempt, 1, 'RETURNED', 'NUMERIC', v_score, v_revision."maxScore",
    NULL, statement_timestamp(), statement_timestamp(), v_marks, 'SYSTEM');
  RETURN QUERY SELECT p_grade, v_target.id, v_assignment.id, v_assignment."classId";
END $$;


CREATE OR REPLACE FUNCTION m05_quiz_member_review_details(p_member text, p_assignment text)
RETURNS TABLE ("attemptId" text, keys jsonb, marks jsonb, explanations jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m."attemptId", m.keys, m.marks, COALESCE((
    SELECT jsonb_object_agg(q->>'id', q->'explanation')
    FROM jsonb_array_elements(r.quiz->'questions') q WHERE q ? 'explanation'
  ), '{}'::jsonb)
  FROM m05_quiz_member_review(p_member, p_assignment) m
  JOIN "SubmissionAttempt" t ON t.id = m."attemptId"
  JOIN "AssignmentRevision" r ON r.id = t."revisionId"
  JOIN "Assignment" a ON a.id = r."assignmentId"
  JOIN "AssignmentRevision" current ON current.id = a."currentRevisionId"
  WHERE a.status = 'CLOSED' OR NOT (current.quiz ? 'assessment' OR r.quiz ? 'assessment')
$$;
