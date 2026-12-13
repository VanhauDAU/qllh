-- @rollback safe: keep the added schema. Serve existing quizzes with quiz-aware code.
ALTER TABLE "AssignmentRevision" ADD COLUMN quiz jsonb NOT NULL DEFAULT 'null';
ALTER TABLE "AssignmentRelease" ADD COLUMN quiz jsonb NOT NULL DEFAULT 'null';
ALTER TABLE "SubmissionAttempt" ADD COLUMN "quizAnswers" jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN "quizAutoScores" jsonb NOT NULL DEFAULT '{}';
ALTER TABLE "GradeRevision" ADD COLUMN "quizMarks" jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN "returnSource" text NOT NULL DEFAULT 'TEACHER', ALTER COLUMN "graderId" DROP NOT NULL;
ALTER TABLE "GradeRevision" ADD CONSTRAINT "grade_return_source" CHECK (
  ("returnSource" = 'TEACHER' AND "graderId" IS NOT NULL) OR
  ("returnSource" = 'SYSTEM' AND state = 'RETURNED')
);

CREATE FUNCTION m05_guard_quiz_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state <> 'DRAFT' AND
     (OLD."quizAnswers", OLD."quizAutoScores") IS DISTINCT FROM (NEW."quizAnswers", NEW."quizAutoScores") THEN
    RAISE EXCEPTION 'M05_FROZEN SubmissionAttempt quiz' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER m05_quiz_attempt_frozen BEFORE UPDATE ON "SubmissionAttempt"
  FOR EACH ROW EXECUTE FUNCTION m05_guard_quiz_attempt();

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
  IF v_attempt."quizAnswers" = '{}'::jsonb AND btrim(v_attempt.text, E' \n\t') = '' AND jsonb_array_length(v_attempt.links) = 0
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

-- Dữ liệu chấm chỉ dùng bởi adapter ghi học viên, sau khi khóa lượt.
CREATE FUNCTION m05_quiz_scoring_input(p_attempt text)
RETURNS TABLE ("revisionId" text, quiz jsonb, answers jsonb, "draftRevisionId" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.id, r.quiz, t."quizAnswers", t."revisionId"
  FROM "Submission" s
  JOIN "SubmissionAttempt" t ON t.id = s."draftAttemptId"
  JOIN "AssignmentTarget" g ON g.id = s."targetId"
  JOIN "Assignment" a ON a.id = g."assignmentId"
  JOIN "AssignmentRevision" r ON r.id = a."currentRevisionId"
  WHERE s.id = m05_member_draft(p_attempt) AND t.id = p_attempt
$$;

CREATE FUNCTION m05_quiz_write_attempt(p_attempt text, p_revision text, p_answers jsonb, p_scores jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE "SubmissionAttempt" t
  SET "quizAnswers" = p_answers, "quizAutoScores" = p_scores, "revisionId" = p_revision
  FROM m05_quiz_scoring_input(p_attempt) r
  WHERE t.id = p_attempt AND t.state = 'DRAFT' AND r."revisionId" = p_revision AND r.quiz <> 'null';
  RETURN FOUND;
END $$;

CREATE FUNCTION m05_quiz_member_answers(p_member text, p_assignment text)
RETURNS TABLE ("attemptId" text, answers jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m."attemptId", a."quizAnswers"
  FROM member_submission(p_member, p_assignment) m JOIN "SubmissionAttempt" a ON a.id = m."attemptId"
$$;

CREATE FUNCTION m05_quiz_member_view(p_member text, p_assignment text)
RETURNS TABLE ("revisionId" text, quiz jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.id, jsonb_build_object(
    'returnMode', r.quiz->'returnMode',
    'groups', r.quiz->'groups',
    'questions', COALESCE((
      SELECT jsonb_agg(q.value - 'key' ORDER BY q.ordinality)
      FROM jsonb_array_elements(r.quiz->'questions') WITH ORDINALITY q
    ), '[]'::jsonb)
  )
  FROM member_assignment_detail(p_member, p_assignment) m
  JOIN "AssignmentRevision" r ON r.id = m."revisionId"
  WHERE r.quiz <> 'null'
$$;

CREATE FUNCTION m05_quiz_member_review(p_member text, p_assignment text)
RETURNS TABLE ("attemptId" text, keys jsonb, marks jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.id, (
    SELECT jsonb_object_agg(q->>'id', q->'key') FROM jsonb_array_elements(r.quiz->'questions') q
  ), (
    SELECT jsonb_object_agg(k, v - 'reason') FROM jsonb_each(g."quizMarks") AS marks(k, v)
  )
  FROM member_submission(p_member, p_assignment) m
  JOIN "SubmissionAttempt" t ON t.id = m."attemptId"
  JOIN member_assignment_detail(p_member, p_assignment) d ON d."revisionId" = t."revisionId"
  JOIN "AssignmentRevision" r ON r.id = t."revisionId"
  JOIN "Assignment" a ON a.id = r."assignmentId"
  JOIN LATERAL (
    SELECT g."quizMarks" FROM "GradeRevision" g
    WHERE g."attemptId" = t.id AND g.state = 'RETURNED' ORDER BY g.number DESC LIMIT 1
  ) g ON true
  WHERE r.quiz <> 'null' AND a.status IN ('PUBLISHED', 'CLOSED') AND (
    a.status = 'CLOSED' OR NOT EXISTS (
      SELECT 1 FROM "AssignmentTarget" target
      LEFT JOIN "Submission" s ON s."targetId" = target.id
      LEFT JOIN "SubmissionAttempt" submitted ON submitted.id = s."currentAttemptId"
      LEFT JOIN "ResubmitRequest" again ON again."targetId" = target.id AND again.status = 'OPEN'
      WHERE target."assignmentId" = a.id AND target."revokedAt" IS NULL AND (
        COALESCE(CASE WHEN again.id IS NOT NULL THEN again."dueAt"
          ELSE COALESCE(target."individualDueAt", a."dueAt") END, 'infinity') >= statement_timestamp()
        OR (a."allowLate" AND (again.id IS NOT NULL OR submitted.id IS NULL))
      )
    )
  )
$$;

-- Worker chỉ trả bản chấm đầu tiên đã chấm hết, của đúng lần nộp đang hiệu lực.
CREATE FUNCTION m05_quiz_auto_return(p_attempt text, p_grade text)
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
  IF v_submission."currentAttemptId" IS DISTINCT FROM p_attempt OR EXISTS (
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

REVOKE ALL ON FUNCTION m05_quiz_scoring_input(text), m05_quiz_write_attempt(text,text,jsonb,jsonb),
  m05_quiz_member_answers(text,text), m05_quiz_member_view(text,text), m05_quiz_member_review(text,text),
  m05_quiz_auto_return(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m05_quiz_scoring_input(text), m05_quiz_write_attempt(text,text,jsonb,jsonb),
  m05_quiz_member_answers(text,text), m05_quiz_member_view(text,text), m05_quiz_member_review(text,text),
  m05_quiz_auto_return(text,text) TO qllh_app;
