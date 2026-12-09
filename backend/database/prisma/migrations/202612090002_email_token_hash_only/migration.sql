-- F-01: mã một lần trong email (kích hoạt giáo viên/admin, xác nhận đổi vai trò)
-- chỉ được lưu dạng đã băm. Từ bản này outbox chỉ mang id + tokenVersion, worker
-- dẫn xuất mã lúc gửi. Dọn mã thô còn sót từ trước:

-- 1. Outbox chưa phát còn giữ mã thô. Sau khi xóa, worker bỏ qua sự kiện này
--    (không dựng lại được link) và Admin dùng "Gửi lại lời mời" để tạo link mới.
UPDATE "OutboxEvent"
SET payload = payload - 'token'
WHERE payload ? 'token';

-- 2. Job email đã kết thúc trong pg-boss còn nguyên link chứa mã. Schema pgboss
--    do `backend/scripts/init.ts` tạo nên có thể chưa tồn tại lúc migrate.
DO $$
BEGIN
  IF to_regclass('pgboss.job') IS NOT NULL THEN
    UPDATE pgboss.job
    SET data = jsonb_set(data, '{text}', '"[redacted]"'::jsonb)
    WHERE name = 'email'
      AND state IN ('completed', 'cancelled', 'failed')
      AND data->>'templateKey' IN (
        'identity.teacher.activation.requested',
        'identity.admin.activation.requested',
        'identity.role-change.consent.requested'
      )
      AND data->>'text' LIKE '%token=%';
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR undefined_column THEN
    RAISE NOTICE 'pgboss email jobs not redacted: %', SQLERRM;
END $$;
