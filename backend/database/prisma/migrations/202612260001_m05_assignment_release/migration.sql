-- @rollback safe: giữ DDL và cột giờ cũ. Mã cũ không thể giao bản nháp thay lịch mới vì lịch mới chỉ nằm ở AssignmentRelease.
BEGIN;

CREATE TYPE "AssignmentReleaseStatus" AS ENUM ('PENDING', 'PUBLISHED', 'CANCELLED', 'SUPERSEDED', 'FAILED');
ALTER TABLE "Assignment" ADD COLUMN "publishFailureReasons" text[] NOT NULL DEFAULT '{}';

CREATE TABLE "AssignmentRelease" (
  id text PRIMARY KEY,
  "workspaceId" text NOT NULL,
  "assignmentId" text NOT NULL,
  "publishAt" timestamptz NOT NULL,
  "requestedById" text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "sealedAt" timestamptz,
  status "AssignmentReleaseStatus" NOT NULL DEFAULT 'PENDING',
  "nextAttemptAt" timestamptz NOT NULL,
  "attemptCount" integer NOT NULL DEFAULT 0 CHECK ("attemptCount" >= 0),
  "lastErrorCode" text,
  "finishedAt" timestamptz,
  reasons text[] NOT NULL DEFAULT '{}',
  recovery jsonb,
  "recoveryHandledAt" timestamptz,
  kind "AssignmentKind" NOT NULL,
  scope "AssignmentScope" NOT NULL,
  "membershipIds" text[] NOT NULL,
  "lessonId" text,
  "dueAt" timestamptz,
  "allowLate" boolean NOT NULL,
  "allowedForms" "SubmissionForm"[] NOT NULL CHECK (cardinality("allowedForms") > 0),
  "notifyOnPublish" boolean NOT NULL,
  title varchar(150) NOT NULL CHECK (char_length(btrim(title)) > 0),
  body varchar(30000) NOT NULL,
  links jsonb NOT NULL CHECK (jsonb_typeof(links) = 'array' AND jsonb_array_length(links) <= 10),
  "gradeMode" "GradeMode" NOT NULL,
  "maxScore" decimal(7,2),
  UNIQUE ("workspaceId", id),
  FOREIGN KEY ("workspaceId", "assignmentId") REFERENCES "Assignment" ("workspaceId", id) ON DELETE CASCADE,
  CHECK ((status = 'PENDING') = ("finishedAt" IS NULL)),
  CHECK ("dueAt" IS NULL OR "dueAt" > "publishAt"),
  CHECK ((scope = 'CLASS' AND cardinality("membershipIds") = 0)
      OR (scope = 'INDIVIDUAL' AND cardinality("membershipIds") > 0)),
  CHECK (CASE WHEN "gradeMode" = 'NUMERIC' THEN "maxScore" IS NOT NULL AND "maxScore" > 0 AND "maxScore" <= 1000
      ELSE "maxScore" IS NULL END),
  CHECK (recovery IS NULL OR status = 'PUBLISHED'),
  CHECK ("recoveryHandledAt" IS NULL OR recovery IS NOT NULL)
);
CREATE UNIQUE INDEX assignment_release_pending ON "AssignmentRelease" ("workspaceId", "assignmentId") WHERE status = 'PENDING';
CREATE INDEX assignment_release_due ON "AssignmentRelease" ("publishAt", id) WHERE status = 'PENDING';
CREATE INDEX assignment_release_lesson ON "AssignmentRelease" ("workspaceId", "lessonId") WHERE status = 'PENDING';
CREATE INDEX assignment_release_history ON "AssignmentRelease" ("workspaceId", "assignmentId");

CREATE TABLE "AssignmentReleaseAttachment" (
  id text PRIMARY KEY,
  "workspaceId" text NOT NULL,
  "releaseId" text NOT NULL,
  "versionId" text NOT NULL,
  caption varchar(200),
  position integer NOT NULL,
  UNIQUE ("workspaceId", "releaseId", "versionId"),
  FOREIGN KEY ("workspaceId", "releaseId") REFERENCES "AssignmentRelease" ("workspaceId", id) ON DELETE CASCADE,
  FOREIGN KEY ("workspaceId", "versionId") REFERENCES "DocumentVersion" ("workspaceId", id) ON DELETE RESTRICT
);
CREATE INDEX assignment_release_attachment_version ON "AssignmentReleaseAttachment" ("workspaceId", "versionId");

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['AssignmentRelease', 'AssignmentReleaseAttachment'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY release_owner ON %I TO %I USING (true) WITH CHECK (true)', t, current_user);
    EXECUTE format('CREATE POLICY release_workspace ON %I USING (
      "workspaceId" = current_setting(''app.workspace_id'', true)
      AND current_setting(''app.actor_role'', true) IN (''TEACHER'', ''SYSTEM''))
      WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true)
      AND current_setting(''app.actor_role'', true) IN (''TEACHER'', ''SYSTEM''))', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT ON "AssignmentRelease", "AssignmentReleaseAttachment" TO qllh_app;
GRANT UPDATE ("sealedAt", status, "nextAttemptAt", "attemptCount", "lastErrorCode",
  "finishedAt", reasons, recovery, "recoveryHandledAt") ON "AssignmentRelease" TO qllh_app;

CREATE FUNCTION m05_guard_release() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  mutable constant text[] := ARRAY['sealedAt','status','nextAttemptAt','attemptCount',
    'lastErrorCode','finishedAt','reasons','recovery','recoveryHandledAt'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- Chỉ FK được xóa lịch cùng bài nháp. Nhật ký hủy nằm ngoài chuỗi FK.
    IF NOT EXISTS (SELECT 1 FROM "Assignment" a WHERE a.id = OLD."assignmentId") THEN RETURN OLD; END IF;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW."sealedAt" IS NULL AND NEW.status = 'PENDING' AND EXISTS (
      SELECT 1 FROM "Assignment" a
      WHERE a.id = NEW."assignmentId" AND a."workspaceId" = NEW."workspaceId"
        AND a.status = 'DRAFT' AND a."lessonId" IS NOT DISTINCT FROM NEW."lessonId"
    ) THEN RETURN NEW; END IF;
  ELSIF OLD.status = 'PUBLISHED'
      AND OLD."recoveryHandledAt" IS NULL AND NEW."recoveryHandledAt" IS NOT NULL
      AND to_jsonb(NEW) - 'recoveryHandledAt' = to_jsonb(OLD) - 'recoveryHandledAt' THEN
    RETURN NEW;
  ELSIF OLD.status = 'PENDING' AND NEW."sealedAt" IS NOT NULL
      AND (OLD."sealedAt" IS NULL OR NEW."sealedAt" = OLD."sealedAt")
      AND to_jsonb(NEW) - mutable = to_jsonb(OLD) - mutable THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'M05_FROZEN AssignmentRelease' USING ERRCODE = '23514';
END $$;

CREATE FUNCTION m05_guard_release_attachment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  sealed timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT r."sealedAt" INTO sealed FROM "AssignmentRelease" r
      WHERE r."workspaceId" = NEW."workspaceId" AND r.id = NEW."releaseId" FOR SHARE;
    IF FOUND AND sealed IS NULL THEN RETURN NEW; END IF;
  ELSIF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM "AssignmentRelease" r WHERE r.id = OLD."releaseId"
  ) THEN RETURN OLD;
  END IF;
  RAISE EXCEPTION 'M05_FROZEN AssignmentReleaseAttachment' USING ERRCODE = '23514';
END $$;

CREATE FUNCTION m05_require_release_sealed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "AssignmentRelease" r WHERE r.id = NEW.id AND r."sealedAt" IS NULL)
  THEN RAISE EXCEPTION 'M05_UNSEALED AssignmentRelease' USING ERRCODE = '23514'; END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER assignment_release_frozen BEFORE INSERT OR UPDATE OR DELETE ON "AssignmentRelease"
  FOR EACH ROW EXECUTE FUNCTION m05_guard_release();
CREATE TRIGGER assignment_release_attachment_frozen BEFORE INSERT OR UPDATE OR DELETE ON "AssignmentReleaseAttachment"
  FOR EACH ROW EXECUTE FUNCTION m05_guard_release_attachment();
CREATE CONSTRAINT TRIGGER assignment_release_sealed AFTER INSERT ON "AssignmentRelease"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m05_require_release_sealed();

CREATE FUNCTION m05_due_releases(p_at timestamptz, p_id text, p_limit integer)
RETURNS TABLE (id text, "workspaceId" text, "assignmentId" text, "publishAt" timestamptz, "attemptCount" integer)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.id, r."workspaceId", r."assignmentId", r."publishAt", r."attemptCount"
  FROM "AssignmentRelease" r
  WHERE current_setting('app.actor_role', true) = 'SYSTEM'
    AND current_setting('app.workspace_id', true) = ''
    AND r.status = 'PENDING' AND r."publishAt" <= statement_timestamp()
    AND r."nextAttemptAt" <= statement_timestamp()
    AND (p_at IS NULL OR (r."publishAt", r.id) > (p_at, p_id))
  ORDER BY r."publishAt", r.id LIMIT least(greatest(p_limit, 1), 100)
$$;

REVOKE ALL ON FUNCTION m05_guard_release(), m05_guard_release_attachment(),
  m05_require_release_sealed(), m05_due_releases(timestamptz, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m05_due_releases(timestamptz, text, integer) TO qllh_app;

-- D30. Báo giáo viên ngay trong migration, kể cả workspace đang khóa.
DO $$
DECLARE
  cancelled integer;
BEGIN
  WITH legacy AS MATERIALIZED (
    SELECT a.id, a."workspaceId", a."classId", a.code, a."scheduledPublishAt", w."ownerId"
    FROM "Assignment" a JOIN "Workspace" w ON w.id = a."workspaceId"
    WHERE a.status = 'DRAFT' AND a."scheduledPublishAt" IS NOT NULL
    FOR UPDATE OF a
  ), updated AS (
    UPDATE "Assignment" a SET "scheduledPublishAt" = NULL, "scheduledById" = NULL,
      "publishFailedAt" = now(), "publishFailureReasons" = ARRAY['POLICY_MIGRATION_RECONFIRM'],
      version = a.version + 1, "updatedAt" = now()
    FROM legacy WHERE a.id = legacy.id RETURNING legacy.*
  ), audited AS (
    INSERT INTO "AuditEvent" (id, "action", "targetType", "targetId", "workspaceId", "before", "after", "reason", "requestId")
    SELECT gen_random_uuid()::text, 'm05.assignment.publish-failed', 'Assignment', id, "workspaceId",
      jsonb_build_object('publishAt', "scheduledPublishAt"),
      jsonb_build_object('reasons', ARRAY['POLICY_MIGRATION_RECONFIRM']),
      'POLICY_MIGRATION_RECONFIRM', '202612260001_m05_assignment_release'
    FROM updated
    RETURNING id, "targetId"
  )
  INSERT INTO "Notification" (id, "userId", "workspaceId", category, kind, "targetType", "targetId", params, "outboxEventId")
  SELECT gen_random_uuid()::text, u."ownerId", u."workspaceId", 'ASSIGNMENT', 'assignment_publish_failed',
    'Assignment', u.id, jsonb_build_object('classId', u."classId", 'code', u.code, 'reason', 'POLICY_MIGRATION_RECONFIRM'),
    audited.id
  FROM updated u JOIN audited ON audited."targetId" = u.id;

  GET DIAGNOSTICS cancelled = ROW_COUNT;
  RAISE NOTICE 'M05 POLICY_MIGRATION_RECONFIRM: %', cancelled;
END $$;

COMMIT;
