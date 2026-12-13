-- @rollback safe: same function signatures; quizzes without "reveal" keep the previous rules.
-- Giáo viên chọn khi nào học viên xem kết quả từng câu (marks) và đáp án, lời giải (answers):
-- RETURNED ngay khi lượt được trả điểm, FINISHED khi học viên không còn lượt nộp được tính,
-- CLOSED khi bài đóng hoặc mọi học viên đã hết hạn, NEVER (chỉ answers) không bao giờ.
CREATE OR REPLACE FUNCTION m05_quiz_member_review_details(p_member text, p_assignment text)
RETURNS TABLE ("attemptId" text, keys jsonb, marks jsonb, explanations jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  -- Quy tắc cũ cho đề chưa cấu hình reveal.
  SELECT m."attemptId", m.keys, m.marks, COALESCE((
    SELECT jsonb_object_agg(q->>'id', q->'explanation')
    FROM jsonb_array_elements(r.quiz->'questions') q WHERE q ? 'explanation'
  ), '{}'::jsonb)
  FROM m05_quiz_member_review(p_member, p_assignment) m
  JOIN "SubmissionAttempt" t ON t.id = m."attemptId"
  JOIN "AssignmentRevision" r ON r.id = t."revisionId"
  JOIN "Assignment" a ON a.id = r."assignmentId"
  JOIN "AssignmentRevision" current ON current.id = a."currentRevisionId"
  WHERE NOT (current.quiz ? 'reveal')
    AND (a.status = 'CLOSED' OR NOT (current.quiz ? 'assessment' OR r.quiz ? 'assessment'))
  UNION ALL
  SELECT v."attemptId",
    CASE WHEN v.show_answers THEN v.keys ELSE '{}'::jsonb END,
    v.marks,
    CASE WHEN v.show_answers THEN v.explanations ELSE '{}'::jsonb END
  FROM (
    SELECT x."attemptId", x.keys, x.marks, x.explanations,
      CASE x.reveal->>'answers'
        WHEN 'RETURNED' THEN true WHEN 'FINISHED' THEN x.finished WHEN 'CLOSED' THEN x.closed
        ELSE false END AS show_answers,
      CASE x.reveal->>'marks'
        WHEN 'RETURNED' THEN true WHEN 'FINISHED' THEN x.finished WHEN 'CLOSED' THEN x.closed
        ELSE false END AS show_marks
    FROM (
      SELECT t.id AS "attemptId", current.quiz->'reveal' AS reveal,
        COALESCE((SELECT jsonb_object_agg(q->>'id', q->'key')
          FROM jsonb_array_elements(r.quiz->'questions') q), '{}'::jsonb) AS keys,
        COALESCE((SELECT jsonb_object_agg(k, v - 'reason')
          FROM jsonb_each(g."quizMarks") AS mk(k, v)), '{}'::jsonb) AS marks,
        COALESCE((SELECT jsonb_object_agg(q->>'id', q->'explanation')
          FROM jsonb_array_elements(r.quiz->'questions') q WHERE q ? 'explanation'), '{}'::jsonb) AS explanations,
        -- Học viên không còn nộp được lượt tính điểm nào.
        a.status = 'CLOSED' OR (
          NOT EXISTS (SELECT 1 FROM "ResubmitRequest" q WHERE q."targetId" = target.id AND q.status = 'OPEN')
          AND (
            current.quiz->'assessment'->>'attempts' IS NULL
            OR (current.quiz->'assessment'->>'attempts')::integer <= (
              SELECT count(*) FROM "SubmissionAttempt" c
              WHERE c."submissionId" = sub.id AND c.state <> 'DRAFT' AND c."resubmitRequestId" IS NULL)
            OR (NOT a."allowLate"
              AND COALESCE(target."individualDueAt", a."dueAt", 'infinity') < statement_timestamp())
          )
        ) AS finished,
        -- Bài đã đóng hoặc không học viên nào còn nộp được (như quy tắc cũ).
        a.status = 'CLOSED' OR NOT EXISTS (
          SELECT 1 FROM "AssignmentTarget" other
          LEFT JOIN "Submission" s ON s."targetId" = other.id
          LEFT JOIN "SubmissionAttempt" submitted ON submitted.id = s."currentAttemptId"
          LEFT JOIN "ResubmitRequest" again ON again."targetId" = other.id AND again.status = 'OPEN'
          WHERE other."assignmentId" = a.id AND other."revokedAt" IS NULL AND (
            COALESCE(CASE WHEN again.id IS NOT NULL THEN again."dueAt"
              ELSE COALESCE(other."individualDueAt", a."dueAt") END, 'infinity') >= statement_timestamp()
            OR (a."allowLate" AND (again.id IS NOT NULL OR submitted.id IS NULL))
          )
        ) AS closed
      FROM member_submission(p_member, p_assignment) m
      JOIN "SubmissionAttempt" t ON t.id = m."attemptId"
      JOIN "Submission" sub ON sub.id = t."submissionId"
      JOIN "AssignmentTarget" target ON target.id = sub."targetId"
      JOIN member_assignment_detail(p_member, p_assignment) d ON d."revisionId" = t."revisionId"
      JOIN "AssignmentRevision" r ON r.id = t."revisionId"
      JOIN "Assignment" a ON a.id = r."assignmentId"
      JOIN "AssignmentRevision" current ON current.id = a."currentRevisionId"
      JOIN LATERAL (
        SELECT g."quizMarks" FROM "GradeRevision" g
        WHERE g."attemptId" = t.id AND g.state = 'RETURNED' ORDER BY g.number DESC LIMIT 1
      ) g ON true
      WHERE r.quiz <> 'null' AND a.status IN ('PUBLISHED', 'CLOSED') AND current.quiz ? 'reveal'
    ) x
  ) v
  WHERE v.show_marks
$$;

-- Học viên cần biết cài đặt để báo khi nào kết quả hiện.
CREATE OR REPLACE FUNCTION m05_quiz_member_view(p_member text, p_assignment text)
RETURNS TABLE ("revisionId" text, quiz jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.id, jsonb_build_object(
    'returnMode', r.quiz->'returnMode',
    'reveal', current.quiz->'reveal',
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
        'table', CASE WHEN q.value->>'kind' = 'TABLE' THEN q.value->'table' ELSE NULL END,
        'wordBank', CASE WHEN q.value->>'kind' = 'BLANKS' THEN q.value->'wordBank' ELSE NULL END
      ) ORDER BY q.ordinality)
      FROM jsonb_array_elements(r.quiz->'questions') WITH ORDINALITY q
    ), '[]'::jsonb)
  ) - CASE WHEN current.quiz ? 'reveal' THEN '' ELSE 'reveal' END
  FROM member_assignment_detail(p_member, p_assignment) m
  JOIN "AssignmentRevision" r ON r.id = m."revisionId"
  JOIN "Assignment" a ON a.id = r."assignmentId"
  JOIN "AssignmentRevision" current ON current.id = a."currentRevisionId"
  WHERE r.quiz <> 'null'
$$;
