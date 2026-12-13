-- @rollback safe: additive member projection of quiz attempt counts.
CREATE FUNCTION m05_member_quiz_retries(p_member text)
RETURNS TABLE ("targetId" text, "maxAttempts" integer, submitted integer, "expiresAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m."targetId", (r.quiz->'assessment'->>'attempts')::integer, (
    SELECT count(*)::integer
    FROM "SubmissionAttempt" t
    WHERE t."submissionId" = s.id AND t.state <> 'DRAFT' AND t."resubmitRequestId" IS NULL
  ), draft."createdAt" + make_interval(mins => (r.quiz->'assessment'->>'minutes')::integer)
  FROM m05_member_targets(p_member) m
  JOIN "Assignment" a ON a.id = m."assignmentId"
  JOIN "AssignmentRevision" r ON r.id = a."currentRevisionId"
  JOIN "Submission" s ON s.id = m."submissionId" AND s."currentAttemptId" IS NOT NULL
  LEFT JOIN "SubmissionAttempt" draft ON draft.id = s."draftAttemptId"
  WHERE m."contentReadable" AND r.quiz->'assessment'->>'attempts' IS NOT NULL
$$;

REVOKE ALL ON FUNCTION m05_member_quiz_retries(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m05_member_quiz_retries(text) TO qllh_app;
