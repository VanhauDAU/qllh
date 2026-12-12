-- @rollback safe: chỉ thêm hàm; giữ m05_unused_files(text) để bản worker trước vẫn chạy.
CREATE FUNCTION m05_orphan_file_page(p_target_id text, p_after_id text, p_limit integer)
RETURNS TABLE ("lastId" text, scanned integer, orphaned integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_workspace text := NULLIF(current_setting('app.workspace_id', true), '');
  v_files text[];
  v_count integer;
BEGIN
  IF COALESCE(current_setting('app.actor_role', true), '') <> 'SYSTEM' OR v_workspace IS NULL THEN
    RAISE EXCEPTION 'M05_NOT_ALLOWED' USING ERRCODE = '42501';
  END IF;

  -- Chốt workspace trước khi đọc tham chiếu: lệnh nộp/chấm lấy KEY SHARE trên
  -- workspace trước khi khóa lớp/bài/đối tượng/lần nộp. Khóa theo từng trang.
  PERFORM 1 FROM "Workspace" w WHERE w.id = v_workspace AND w.status = 'ACTIVE' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT array_agg(page.id ORDER BY page.id) INTO v_files
  FROM (
    SELECT m.id FROM "MediaAsset" m
    WHERE m."workspaceId" = v_workspace AND m.status = 'READY'
      AND (p_after_id IS NULL OR m.id > p_after_id)
      AND (
        (p_target_id IS NULL AND m.purpose IN ('SUBMISSION_FILE', 'GRADE_FILE'))
        OR (m.purpose = 'SUBMISSION_FILE' AND m.id IN (
          SELECT f."assetId" FROM "Submission" s
          JOIN "SubmissionAttempt" t ON t."workspaceId" = s."workspaceId" AND t."submissionId" = s.id
          JOIN "SubmissionFile" f ON f."workspaceId" = t."workspaceId" AND f."attemptId" = t.id
          WHERE s."workspaceId" = v_workspace AND s."targetId" = p_target_id
        ))
      )
    ORDER BY m.id
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 1), 1), 100)
    -- Không đợi tác vụ lưu trữ đang xử lý tệp. Lượt dọn hằng ngày kiểm lại.
    FOR UPDATE OF m SKIP LOCKED
  ) page;
  IF v_files IS NULL THEN RETURN; END IF;

  -- Câu lệnh mới đọc snapshot sau khi đã có khóa. Một tham chiếu còn dùng
  -- trong bất kỳ bài nào đủ để giữ tệp, kể cả lần RETAINED hoặc bản chấm nháp.
  UPDATE "MediaAsset" m SET status = 'ORPHANED', "updatedAt" = clock_timestamp()
  WHERE m."workspaceId" = v_workspace AND m.id = ANY(v_files) AND m.status = 'READY'
    AND (
      (m.purpose = 'SUBMISSION_FILE' AND NOT EXISTS (
        SELECT 1 FROM "SubmissionFile" f
        JOIN "SubmissionAttempt" t ON t."workspaceId" = f."workspaceId" AND t.id = f."attemptId"
        WHERE f."workspaceId" = v_workspace AND f."assetId" = m.id
          AND (t.state <> 'SUPERSEDED' OR EXISTS (
            SELECT 1 FROM "GradeRevision" g WHERE g."workspaceId" = v_workspace AND g."attemptId" = t.id
          ))
      ))
      OR (m.purpose = 'GRADE_FILE' AND NOT EXISTS (
        SELECT 1 FROM "GradeAttachment" x WHERE x."workspaceId" = v_workspace AND x."assetId" = m.id
      ))
    );
  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN QUERY SELECT v_files[cardinality(v_files)], cardinality(v_files), v_count;
END $$;
REVOKE ALL ON FUNCTION m05_orphan_file_page(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m05_orphan_file_page(text, text, integer) TO qllh_app;
