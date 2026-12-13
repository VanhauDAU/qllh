-- @rollback safe: extra read function and stricter public projection.
CREATE OR REPLACE FUNCTION m05_quiz_member_view(p_member text, p_assignment text)
RETURNS TABLE ("revisionId" text, quiz jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.id, jsonb_build_object(
    'returnMode', r.quiz->'returnMode',
    'groups', r.quiz->'groups',
    'questions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', q.value->'id',
        'kind', q.value->'kind',
        'prompt', q.value->'prompt',
        'points', q.value->'points',
        'groupId', q.value->'groupId',
        'media', q.value->'media',
        'choices', q.value->'choices',
        'slots', q.value->'slots',
        'wordBank', CASE WHEN q.value->>'kind' = 'BLANKS' THEN q.value->'wordBank' ELSE NULL END
      ) ORDER BY q.ordinality)
      FROM jsonb_array_elements(r.quiz->'questions') WITH ORDINALITY q
    ), '[]'::jsonb)
  )
  FROM member_assignment_detail(p_member, p_assignment) m
  JOIN "AssignmentRevision" r ON r.id = m."revisionId"
  WHERE r.quiz <> 'null'
$$;

CREATE FUNCTION m05_quiz_member_review_details(p_member text, p_assignment text)
RETURNS TABLE ("attemptId" text, keys jsonb, marks jsonb, explanations jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m."attemptId", m.keys, m.marks, COALESCE((
    SELECT jsonb_object_agg(q->>'id', q->'explanation')
    FROM jsonb_array_elements(r.quiz->'questions') q WHERE q ? 'explanation'
  ), '{}'::jsonb)
  FROM m05_quiz_member_review(p_member, p_assignment) m
  JOIN "SubmissionAttempt" t ON t.id = m."attemptId"
  JOIN "AssignmentRevision" r ON r.id = t."revisionId"
$$;

REVOKE ALL ON FUNCTION m05_quiz_member_review_details(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m05_quiz_member_review_details(text, text) TO qllh_app;
