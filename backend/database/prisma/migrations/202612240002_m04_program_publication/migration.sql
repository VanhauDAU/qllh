-- ADR 0015: công bố chương trình — tách bản soạn khỏi bản học viên đọc.
-- Thiết kế: docs/02-tong-quan/m04-cong-bo-chuong-trinh-thiet-ke.md mục 7, 8.3, 11.
-- @rollback unsafe: old program code cannot enforce publication lifecycle after cutover
-- Chạy bằng owner, cả tệp trong một transaction: không có lúc nào bảng mới đã
-- có mà hàm của học viên còn đọc bản soạn.

-- --- 1. Bảng -----------------------------------------------------------------
CREATE TYPE "ProgramPolicyMode" AS ENUM ('MANUAL', 'BEFORE_START', 'AT_START', 'ON_COMPLETION');
CREATE TYPE "ProgramReleaseMode" AS ENUM ('BEFORE_START', 'AT_START', 'ON_COMPLETION', 'FIXED_TIME');
CREATE TYPE "ProgramReleaseStatus" AS ENUM ('PENDING', 'PUBLISHED', 'CANCELLED', 'SUPERSEDED', 'FAILED');
CREATE TYPE "ProgramVisibility" AS ENUM ('NEVER', 'VISIBLE', 'HIDDEN');
CREATE TYPE "ProgramRevisionOrigin" AS ENUM ('MANUAL', 'SCHEDULED', 'MIGRATION');

CREATE TABLE "ClassProgramPolicy" (
    "classId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "defaultMode" "ProgramPolicyMode" NOT NULL DEFAULT 'MANUAL',
    "defaultOffsetMinutes" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ClassProgramPolicy_pkey" PRIMARY KEY ("classId")
);

CREATE TABLE "LessonPlanPublication" (
    "lessonId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "visibility" "ProgramVisibility" NOT NULL DEFAULT 'NEVER',
    "currentRevisionId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "lastRevisionNo" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMPTZ,
    "updatedById" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "LessonPlanPublication_pkey" PRIMARY KEY ("lessonId")
);

CREATE TABLE "LessonPlanPublicRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "revisionNo" INTEGER NOT NULL,
    "sourceDraftVersion" INTEGER NOT NULL,
    "title" VARCHAR(150) NOT NULL DEFAULT '',
    "objectives" VARCHAR(2000) NOT NULL DEFAULT '',
    "content" VARCHAR(10000) NOT NULL DEFAULT '',
    "preparation" VARCHAR(2000) NOT NULL DEFAULT '',
    "studentNotes" VARCHAR(5000) NOT NULL DEFAULT '',
    "contentHash" VARCHAR(64) NOT NULL,
    "origin" "ProgramRevisionOrigin" NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonPlanPublicRevision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LessonPlanRelease" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "mode" "ProgramReleaseMode" NOT NULL,
    "offsetMinutes" INTEGER,
    "fixedAt" TIMESTAMPTZ,
    "dueAt" TIMESTAMPTZ,
    "status" "ProgramReleaseStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "reasonCode" VARCHAR(40),
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastErrorCode" VARCHAR(60),
    "finishedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "LessonPlanRelease_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ClassSyllabusPublication" (
    "classId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "visibility" "ProgramVisibility" NOT NULL DEFAULT 'NEVER',
    "currentRevisionId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "lastRevisionNo" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMPTZ,
    "updatedById" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ClassSyllabusPublication_pkey" PRIMARY KEY ("classId")
);

CREATE TABLE "ClassSyllabusPublicRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "revisionNo" INTEGER NOT NULL,
    "sourceDraftVersion" INTEGER NOT NULL,
    "overview" VARCHAR(10000) NOT NULL,
    "contentHash" VARCHAR(64) NOT NULL,
    "origin" "ProgramRevisionOrigin" NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassSyllabusPublicRevision_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClassProgramPolicy_workspaceId_classId_key" ON "ClassProgramPolicy"("workspaceId", "classId");
CREATE UNIQUE INDEX "LessonPlanPublication_workspaceId_lessonId_key" ON "LessonPlanPublication"("workspaceId", "lessonId");
CREATE UNIQUE INDEX "LessonPlanPublicRevision_workspaceId_lessonId_revisionNo_key" ON "LessonPlanPublicRevision"("workspaceId", "lessonId", "revisionNo");
CREATE UNIQUE INDEX "LessonPlanPublicRevision_workspaceId_lessonId_id_key" ON "LessonPlanPublicRevision"("workspaceId", "lessonId", "id");
CREATE INDEX "LessonPlanRelease_workspaceId_lessonId_createdAt_idx" ON "LessonPlanRelease"("workspaceId", "lessonId", "createdAt");
CREATE UNIQUE INDEX "LessonPlanRelease_workspaceId_id_key" ON "LessonPlanRelease"("workspaceId", "id");
CREATE UNIQUE INDEX "ClassSyllabusPublication_workspaceId_classId_key" ON "ClassSyllabusPublication"("workspaceId", "classId");
CREATE UNIQUE INDEX "ClassSyllabusPublicRevision_workspaceId_classId_revisionNo_key" ON "ClassSyllabusPublicRevision"("workspaceId", "classId", "revisionNo");
CREATE UNIQUE INDEX "ClassSyllabusPublicRevision_workspaceId_classId_id_key" ON "ClassSyllabusPublicRevision"("workspaceId", "classId", "id");
ALTER TABLE "ClassProgramPolicy" ADD CONSTRAINT "ClassProgramPolicy_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassProgramPolicy" ADD CONSTRAINT "ClassProgramPolicy_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LessonPlanPublication" ADD CONSTRAINT "LessonPlanPublication_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LessonPlanPublication" ADD CONSTRAINT "LessonPlanPublication_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LessonPlanPublication" ADD CONSTRAINT "LessonPlanPublication_workspaceId_lessonId_currentRevision_fkey" FOREIGN KEY ("workspaceId", "lessonId", "currentRevisionId") REFERENCES "LessonPlanPublicRevision"("workspaceId", "lessonId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LessonPlanPublicRevision" ADD CONSTRAINT "LessonPlanPublicRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LessonPlanPublicRevision" ADD CONSTRAINT "LessonPlanPublicRevision_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LessonPlanRelease" ADD CONSTRAINT "LessonPlanRelease_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LessonPlanRelease" ADD CONSTRAINT "LessonPlanRelease_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LessonPlanRelease" ADD CONSTRAINT "LessonPlanRelease_workspaceId_lessonId_revisionId_fkey" FOREIGN KEY ("workspaceId", "lessonId", "revisionId") REFERENCES "LessonPlanPublicRevision"("workspaceId", "lessonId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSyllabusPublication" ADD CONSTRAINT "ClassSyllabusPublication_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSyllabusPublication" ADD CONSTRAINT "ClassSyllabusPublication_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSyllabusPublication" ADD CONSTRAINT "ClassSyllabusPublication_workspaceId_classId_currentRevisi_fkey" FOREIGN KEY ("workspaceId", "classId", "currentRevisionId") REFERENCES "ClassSyllabusPublicRevision"("workspaceId", "classId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSyllabusPublicRevision" ADD CONSTRAINT "ClassSyllabusPublicRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSyllabusPublicRevision" ADD CONSTRAINT "ClassSyllabusPublicRevision_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- --- 2. Ràng buộc (lớp chặn cuối; service kiểm bằng Zod trước) ---------------
ALTER TABLE "ClassProgramPolicy"
  ADD CONSTRAINT "program_policy_offset" CHECK (
    ("defaultMode" = 'BEFORE_START') = ("defaultOffsetMinutes" IS NOT NULL)
    AND ("defaultOffsetMinutes" IS NULL OR "defaultOffsetMinutes" BETWEEN 1 AND 10080)),
  ADD CONSTRAINT "program_policy_version" CHECK ("version" >= 0);
-- NEVER chưa có bản nào; VISIBLE/HIDDEN luôn chỉ vào một bản cụ thể.
ALTER TABLE "LessonPlanPublication"
  ADD CONSTRAINT "plan_publication_pointer" CHECK (("visibility" = 'NEVER') = ("currentRevisionId" IS NULL)),
  ADD CONSTRAINT "plan_publication_counters" CHECK ("version" >= 0 AND "lastRevisionNo" >= 0);
ALTER TABLE "ClassSyllabusPublication"
  ADD CONSTRAINT "syllabus_publication_pointer" CHECK (("visibility" = 'NEVER') = ("currentRevisionId" IS NULL)),
  ADD CONSTRAINT "syllabus_publication_counters" CHECK ("version" >= 0 AND "lastRevisionNo" >= 0);
-- D22: không có bản công khai rỗng.
ALTER TABLE "LessonPlanPublicRevision"
  ADD CONSTRAINT "plan_revision_no" CHECK ("revisionNo" > 0 AND "sourceDraftVersion" >= 0),
  ADD CONSTRAINT "plan_revision_not_empty" CHECK (
    ("title" || "objectives" || "content" || "preparation" || "studentNotes") <> ''),
  ADD CONSTRAINT "plan_revision_author" CHECK ("createdById" IS NOT NULL OR "origin" = 'MIGRATION');
ALTER TABLE "ClassSyllabusPublicRevision"
  ADD CONSTRAINT "syllabus_revision_no" CHECK ("revisionNo" > 0 AND "sourceDraftVersion" >= 0),
  ADD CONSTRAINT "syllabus_revision_not_empty" CHECK ("overview" <> ''),
  ADD CONSTRAINT "syllabus_revision_author" CHECK ("createdById" IS NOT NULL OR "origin" = 'MIGRATION');
ALTER TABLE "LessonPlanRelease"
  ADD CONSTRAINT "plan_release_offset" CHECK (
    ("mode" = 'BEFORE_START') = ("offsetMinutes" IS NOT NULL)
    AND ("offsetMinutes" IS NULL OR "offsetMinutes" BETWEEN 1 AND 10080)),
  ADD CONSTRAINT "plan_release_fixed" CHECK (("mode" = 'FIXED_TIME') = ("fixedAt" IS NOT NULL)),
  ADD CONSTRAINT "plan_release_due" CHECK ("mode" = 'ON_COMPLETION' OR "dueAt" IS NOT NULL),
  ADD CONSTRAINT "plan_release_finished" CHECK (("status" = 'PENDING') = ("finishedAt" IS NULL)),
  ADD CONSTRAINT "plan_release_attempts" CHECK ("attemptCount" >= 0);

-- D06: mỗi buổi tối đa một yêu cầu đang chờ.
CREATE UNIQUE INDEX "lesson_plan_release_pending" ON "LessonPlanRelease" ("workspaceId", "lessonId") WHERE "status" = 'PENDING';
-- Worker chỉ quét yêu cầu đến hạn, không quét cả bảng.
CREATE INDEX "lesson_plan_release_due" ON "LessonPlanRelease" ("dueAt", "id") WHERE "status" = 'PENDING' AND "dueAt" IS NOT NULL;

-- Bản chốt bất biến: không UPDATE dưới bất kỳ vai trò nào.
CREATE FUNCTION m04_program_revision_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'M04_PROGRAM_REVISION_IMMUTABLE %', TG_TABLE_NAME USING ERRCODE = '23514';
END $$;
CREATE TRIGGER plan_revision_immutable BEFORE UPDATE ON "LessonPlanPublicRevision" FOR EACH ROW
  EXECUTE FUNCTION m04_program_revision_immutable();
CREATE TRIGGER syllabus_revision_immutable BEFORE UPDATE ON "ClassSyllabusPublicRevision" FOR EACH ROW
  EXECUTE FUNCTION m04_program_revision_immutable();

-- Yêu cầu đã kết thúc không mở lại; nội dung và cách hẹn của một yêu cầu không
-- đổi (muốn đổi thì tạo yêu cầu mới, dòng cũ thành SUPERSEDED).
CREATE FUNCTION m04_program_release_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" <> 'PENDING' THEN
    RAISE EXCEPTION 'M04_PROGRAM_RELEASE_FINISHED' USING ERRCODE = '23514';
  END IF;
  IF (NEW."workspaceId", NEW."lessonId", NEW."revisionId", NEW."mode", NEW."requestedById")
       IS DISTINCT FROM (OLD."workspaceId", OLD."lessonId", OLD."revisionId", OLD."mode", OLD."requestedById")
     OR NEW."offsetMinutes" IS DISTINCT FROM OLD."offsetMinutes"
     OR NEW."fixedAt" IS DISTINCT FROM OLD."fixedAt" THEN
    RAISE EXCEPTION 'M04_PROGRAM_RELEASE_IMMUTABLE' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER plan_release_guard BEFORE UPDATE ON "LessonPlanRelease" FOR EACH ROW
  EXECUTE FUNCTION m04_program_release_guard();
CREATE TRIGGER plan_publication_immutable BEFORE UPDATE ON "LessonPlanPublication" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'lessonId');
CREATE TRIGGER syllabus_publication_immutable BEFORE UPDATE ON "ClassSyllabusPublication" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId');
CREATE TRIGGER program_policy_immutable BEFORE UPDATE ON "ClassProgramPolicy" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId');

-- --- 3. Chuẩn hóa và mã băm nội dung công khai --------------------------------
-- Cùng kết quả với normalizePublicText()/programContentHash() bên TypeScript:
-- tập khoảng trắng là đúng tập String.prototype.trim() của JavaScript. Dùng khi
-- backfill và để danh sách buổi biết "có sửa đổi chưa công bố" mà không tải chữ.
CREATE FUNCTION m04_public_text(p_value text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(replace(replace(COALESCE(p_value, ''), E'\r\n', E'\n'), E'\r', E'\n'),
    E' \t\n\u000B\f\r                 　﻿')
$$;
CREATE FUNCTION m04_public_hash(VARIADIC p_values text[]) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT encode(sha256(convert_to(string_agg(
    octet_length(convert_to(m04_public_text(v), 'UTF8'))::text || ':' || m04_public_text(v), '' ORDER BY i), 'UTF8')), 'hex')
  FROM unnest(p_values) WITH ORDINALITY AS t(v, i)
$$;

-- --- 4. Backfill: chốt đúng phần học viên đang được xem (mục 11.2) ------------
-- Buổi đã công bố lịch (kể cả đang hủy: projection vẫn ẩn, khôi phục thì hiện
-- lại như trước). `steps` trước đây công khai nay thành nội bộ: KHÔNG chép, vì
-- ghi chú bước có thể chứa đáp án; bản soạn giữ nguyên. Không tạo lịch hẹn.
INSERT INTO "LessonPlanPublicRevision" ("id", "workspaceId", "lessonId", "revisionNo", "sourceDraftVersion",
  "title", "objectives", "content", "preparation", "studentNotes", "contentHash", "origin")
SELECT gen_random_uuid()::text, p."workspaceId", p."lessonId", 1, p."version",
  m04_public_text(p.title), m04_public_text(p.objectives), m04_public_text(p.content),
  m04_public_text(p.preparation), m04_public_text(p."studentNotes"),
  m04_public_hash(p.title, p.objectives, p.content, p.preparation, p."studentNotes"), 'MIGRATION'
FROM "LessonPlan" p
JOIN "Lesson" l ON l."workspaceId" = p."workspaceId" AND l.id = p."lessonId"
WHERE l."publishedAt" IS NOT NULL AND l.status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED')
  AND m04_public_text(p.title || p.objectives || p.content || p.preparation || p."studentNotes") <> '';
INSERT INTO "LessonPlanPublication" ("lessonId", "workspaceId", "visibility", "currentRevisionId", "version",
  "lastRevisionNo", "publishedAt", "updatedAt")
SELECT r."lessonId", r."workspaceId", 'VISIBLE', r.id, 1, 1, now(), now() FROM "LessonPlanPublicRevision" r;

INSERT INTO "ClassSyllabusPublicRevision" ("id", "workspaceId", "classId", "revisionNo", "sourceDraftVersion",
  "overview", "contentHash", "origin")
SELECT gen_random_uuid()::text, s."workspaceId", s."classId", 1, s."version",
  m04_public_text(s.overview), m04_public_hash(s.overview), 'MIGRATION'
FROM "ClassSyllabus" s
WHERE m04_public_text(s.overview) <> '';
INSERT INTO "ClassSyllabusPublication" ("classId", "workspaceId", "visibility", "currentRevisionId", "version",
  "lastRevisionNo", "publishedAt", "updatedAt")
SELECT r."classId", r."workspaceId", 'VISIBLE', r.id, 1, 1, now(), now() FROM "ClassSyllabusPublicRevision" r;

-- Lịch sử công bố đọc từ AuditEvent: ghi rõ nguồn là chuyển đổi dữ liệu.
INSERT INTO "AuditEvent" ("id", "action", "targetType", "targetId", "workspaceId", "after", "requestId")
SELECT gen_random_uuid()::text, 'm04.program.publication.migrated', 'LessonPlanPublication', r."lessonId", r."workspaceId",
  jsonb_build_object('revisionId', r.id, 'revisionNo', 1, 'publicationVersion', 1), 'migration-202612240002'
FROM "LessonPlanPublicRevision" r
UNION ALL
SELECT gen_random_uuid()::text, 'm04.program.syllabus.migrated', 'ClassSyllabusPublication', r."classId", r."workspaceId",
  jsonb_build_object('revisionId', r.id, 'revisionNo', 1, 'publicationVersion', 1), 'migration-202612240002'
FROM "ClassSyllabusPublicRevision" r;

-- Số liệu đối soát (chỉ số đếm) và chốt chặn: lệch thì hủy cả migration.
DO $$
DECLARE
  plans bigint; revisions bigint; private_only bigint; syllabi bigint; overviews bigint;
BEGIN
  SELECT count(*) INTO plans FROM "LessonPlan";
  SELECT count(*) INTO revisions FROM "LessonPlanPublicRevision";
  SELECT count(*) INTO private_only FROM "LessonPlan" p
    WHERE m04_public_text(p.title || p.objectives || p.content || p.preparation || p."studentNotes") = '';
  SELECT count(*) INTO syllabi FROM "ClassSyllabus";
  SELECT count(*) INTO overviews FROM "ClassSyllabusPublicRevision";
  IF (SELECT count(*) FROM "LessonPlanPublication") <> revisions
     OR (SELECT count(*) FROM "ClassSyllabusPublication") <> overviews THEN
    RAISE EXCEPTION 'M04_PROGRAM_BACKFILL_MISMATCH';
  END IF;
  RAISE NOTICE 'm04 program backfill: plans=%, published=%, without_public_text=%, syllabi=%, published_overviews=%',
    plans, revisions, private_only, syllabi, overviews;
END $$;

-- --- 5. RLS: giáo viên (và worker) theo workspace; học viên không có quyền ----
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ClassProgramPolicy', 'LessonPlanPublication', 'LessonPlanPublicRevision',
    'LessonPlanRelease', 'ClassSyllabusPublication', 'ClassSyllabusPublicRevision'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("workspaceId" = current_setting(''app.workspace_id'', true) AND m03_workspace_writer()) WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true) AND m03_workspace_writer())',
      lower(t) || '_workspace', t);
  END LOOP;
  -- Owner đọc để các hàm SECURITY DEFINER bên dưới chạy được; chỉ hai bảng
  -- trigger khóa workspace cần sửa mới có quyền ghi.
  FOREACH t IN ARRAY ARRAY['ClassProgramPolicy', 'LessonPlanPublicRevision', 'ClassSyllabusPublication',
    'ClassSyllabusPublicRevision'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO %I USING (true)', lower(t) || '_owner_lookup', t, current_user);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['LessonPlanPublication', 'LessonPlanRelease'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL TO %I USING (true) WITH CHECK (true)', lower(t) || '_owner_all', t, current_user);
  END LOOP;
END $$;
-- Worker tìm yêu cầu đến hạn của mọi workspace: chỉ đọc, chỉ ngữ cảnh SYSTEM
-- không gắn workspace; xử lý vẫn trong ngữ cảnh SYSTEM của đúng workspace.
CREATE POLICY "lessonplanrelease_system_scan" ON "LessonPlanRelease" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND current_setting('app.workspace_id', true) = '');

GRANT SELECT, INSERT, UPDATE ON "ClassProgramPolicy", "LessonPlanPublication", "LessonPlanRelease",
  "ClassSyllabusPublication" TO qllh_app;
-- Bản chốt: không cấp UPDATE, không cấp DELETE (D24).
GRANT SELECT, INSERT ON "LessonPlanPublicRevision", "ClassSyllabusPublicRevision" TO qllh_app;

-- --- 6. Khóa workspace hủy mọi lịch đang chờ (D23, EX33/EX34) ------------------
-- Trạng thái workspace đổi ở nhiều lệnh M01. Đặt ở DB để không lệnh nào bỏ sót
-- và việc hủy nằm trong chính transaction khóa: khóa rồi mở giữa hai lượt worker
-- không làm lịch cũ chạy lại.
CREATE FUNCTION m04_cancel_program_releases_on_lock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  WITH cancelled AS (
    UPDATE "LessonPlanRelease" r
       SET "status" = 'CANCELLED', "reasonCode" = 'WORKSPACE_LOCKED',
           "finishedAt" = clock_timestamp(), "updatedAt" = clock_timestamp()
     WHERE r."workspaceId" = NEW.id AND r."status" = 'PENDING'
    RETURNING r.id, r."lessonId", r."revisionId", r."mode", r."dueAt", r."requestedById"
  ), bumped AS (
    UPDATE "LessonPlanPublication" p
       SET "version" = p."version" + 1, "updatedById" = NULL, "updatedAt" = clock_timestamp()
      FROM cancelled c
     WHERE p."workspaceId" = NEW.id AND p."lessonId" = c."lessonId"
    RETURNING p."lessonId", p."version"
  )
  INSERT INTO "AuditEvent" ("id", "action", "targetType", "targetId", "workspaceId", "after", "requestId")
  SELECT gen_random_uuid()::text, 'm04.program.publication.pending_cancelled', 'LessonPlanPublication',
    c."lessonId", NEW.id,
    jsonb_build_object('releaseId', c.id, 'revisionId', c."revisionId",
      'revisionNo', (SELECT r."revisionNo" FROM "LessonPlanPublicRevision" r WHERE r.id = c."revisionId"),
      'mode', c."mode", 'dueAt', c."dueAt", 'reasonCode', 'WORKSPACE_LOCKED',
      'requestedById', c."requestedById", 'publicationVersion', b."version"),
    COALESCE(NULLIF(current_setting('app.request_id', true), ''), 'workspace-lock')
  FROM cancelled c LEFT JOIN bumped b ON b."lessonId" = c."lessonId";
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION m04_cancel_program_releases_on_lock() FROM PUBLIC;
CREATE TRIGGER workspace_cancel_program_releases AFTER UPDATE OF "status" ON "Workspace" FOR EACH ROW
  WHEN (OLD."status" = 'ACTIVE' AND NEW."status" <> 'ACTIVE')
  EXECUTE FUNCTION m04_cancel_program_releases_on_lock();

-- --- 7. Projection cho học viên: CHỈ bản chốt đang mở -------------------------
-- Quyền đọc, phạm vi SNAPSHOT và điều kiện buổi giữ nguyên như trước. Không hàm
-- nào dưới đây JOIN "LessonPlan"/"ClassSyllabus": chưa công bố thì rỗng, không
-- lấy bản soạn thay thế.

-- Hàm cũ giữ nguyên kiểu trả về để mã cũ còn sót không lộ bản soạn; `steps`
-- luôn rỗng vì các bước dạy là nội bộ (D04).
CREATE OR REPLACE FUNCTION member_lesson_plans(p_membership_id text)
RETURNS TABLE (
  "lessonId" text, code text, "lessonTitle" text, "startsAt" timestamptz, "endsAt" timestamptz,
  timezone text, status "LessonStatus", "hasPlan" boolean,
  title text, objectives text, steps jsonb, content text, preparation text, "studentNotes" text,
  "updatedAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT l.id, l.code, l.title::text, l."startsAt", l."endsAt", l.timezone::text, l.status,
    r.id IS NOT NULL,
    COALESCE(r.title, '')::text, COALESCE(r.objectives, '')::text, '[]'::jsonb,
    COALESCE(r.content, '')::text, COALESCE(r.preparation, '')::text, COALESCE(r."studentNotes", '')::text,
    CASE WHEN r.id IS NOT NULL THEN p."publishedAt" END
  FROM m04_member_access(p_membership_id) acc
  JOIN "Lesson" l ON l."classId" = acc."classId"
  LEFT JOIN "LessonPlanPublication" p ON p."workspaceId" = l."workspaceId" AND p."lessonId" = l.id AND p."visibility" = 'VISIBLE'
  LEFT JOIN "LessonPlanPublicRevision" r ON r."workspaceId" = p."workspaceId" AND r."lessonId" = p."lessonId" AND r.id = p."currentRevisionId"
  WHERE acc.mode IN ('LIVE', 'SNAPSHOT')
    AND l.status IN ('SCHEDULED', 'COMPLETED') AND l."publishedAt" IS NOT NULL
    AND (acc.mode = 'LIVE' OR l."startsAt" < acc."completedAt")
  ORDER BY l."startsAt", l.id
$$;

CREATE OR REPLACE FUNCTION member_class_syllabus(p_membership_id text)
RETURNS TABLE ("classId" text, "className" text, overview text, "updatedAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT c.id, c.name::text, COALESCE(r.overview, '')::text,
    CASE WHEN r.id IS NOT NULL THEN p."publishedAt" END
  FROM m04_member_access(p_membership_id) acc
  JOIN "Classroom" c ON c.id = acc."classId"
  LEFT JOIN "ClassSyllabusPublication" p ON p."workspaceId" = c."workspaceId" AND p."classId" = c.id AND p."visibility" = 'VISIBLE'
  LEFT JOIN "ClassSyllabusPublicRevision" r ON r."workspaceId" = p."workspaceId" AND r."classId" = p."classId" AND r.id = p."currentRevisionId"
  WHERE acc.mode IN ('LIVE', 'SNAPSHOT')
$$;

-- Lộ trình: thông tin lịch + trạng thái mở, không kèm chữ của từng buổi. Lịch
-- chờ chỉ trả khi nội dung CHƯA mở; đang mở thì học viên không biết có lịch
-- cập nhật (EX61).
CREATE FUNCTION member_program(p_membership_id text)
RETURNS TABLE (
  "lessonId" text, code text, "lessonTitle" text, "startsAt" timestamptz, "endsAt" timestamptz,
  timezone text, status "LessonStatus", open boolean, "publishedTitle" text, "publishedAt" timestamptz,
  "pendingMode" "ProgramReleaseMode", "pendingDueAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT l.id, l.code, l.title::text, l."startsAt", l."endsAt", l.timezone::text, l.status,
    r.id IS NOT NULL, NULLIF(r.title, '')::text, CASE WHEN r.id IS NOT NULL THEN p."publishedAt" END,
    q."mode", q."dueAt"
  FROM m04_member_access(p_membership_id) acc
  JOIN "Lesson" l ON l."classId" = acc."classId"
  LEFT JOIN "LessonPlanPublication" p ON p."workspaceId" = l."workspaceId" AND p."lessonId" = l.id AND p."visibility" = 'VISIBLE'
  LEFT JOIN "LessonPlanPublicRevision" r ON r."workspaceId" = p."workspaceId" AND r."lessonId" = p."lessonId" AND r.id = p."currentRevisionId"
  LEFT JOIN "LessonPlanRelease" q ON r.id IS NULL AND q."workspaceId" = l."workspaceId" AND q."lessonId" = l.id AND q."status" = 'PENDING'
  WHERE acc.mode IN ('LIVE', 'SNAPSHOT')
    AND l.status IN ('SCHEDULED', 'COMPLETED') AND l."publishedAt" IS NOT NULL
    AND (acc.mode = 'LIVE' OR l."startsAt" < acc."completedAt")
  ORDER BY l."startsAt", l.id
$$;

-- Chi tiết một buổi trong đúng tập lộ trình ở trên; ngoài tập đó không có dòng.
CREATE FUNCTION member_program_lesson(p_membership_id text, p_lesson_id text)
RETURNS TABLE (
  "lessonId" text, code text, "lessonTitle" text, "startsAt" timestamptz, "endsAt" timestamptz,
  timezone text, status "LessonStatus", open boolean, "publishedAt" timestamptz,
  "pendingMode" "ProgramReleaseMode", "pendingDueAt" timestamptz,
  title text, objectives text, content text, preparation text, "studentNotes" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m."lessonId", m.code, m."lessonTitle", m."startsAt", m."endsAt", m.timezone, m.status, m.open, m."publishedAt",
    m."pendingMode", m."pendingDueAt",
    r.title::text, r.objectives::text, r.content::text, r.preparation::text, r."studentNotes"::text
  FROM member_program(p_membership_id) m
  LEFT JOIN "LessonPlanPublication" p ON m.open AND p."lessonId" = m."lessonId"
  LEFT JOIN "LessonPlanPublicRevision" r ON r."workspaceId" = p."workspaceId" AND r."lessonId" = p."lessonId" AND r.id = p."currentRevisionId"
  WHERE m."lessonId" = p_lesson_id
$$;

REVOKE ALL ON FUNCTION member_program(text), member_program_lesson(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION member_program(text), member_program_lesson(text, text) TO qllh_app;
