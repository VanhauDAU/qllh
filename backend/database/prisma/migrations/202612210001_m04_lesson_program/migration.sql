-- ADR 0013 (đợt 3): tab Chương trình — giáo án theo buổi, mẫu giáo án, tổng quan lớp.
-- Thiết kế: docs/02-tong-quan/m04-nhan-xet-chuong-trinh-thiet-ke.md mục 4, Q06–Q09.
-- Chạy bằng owner (giống các migration trước).

-- --- 1. Bảng -----------------------------------------------------------------
CREATE TABLE "LessonPlan" (
    "lessonId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" VARCHAR(150) NOT NULL DEFAULT '',
    "objectives" VARCHAR(2000) NOT NULL DEFAULT '',
    "steps" JSONB NOT NULL DEFAULT '[]',
    "content" VARCHAR(10000) NOT NULL DEFAULT '',
    "preparation" VARCHAR(2000) NOT NULL DEFAULT '',
    "studentNotes" VARCHAR(5000) NOT NULL DEFAULT '',
    "teacherNote" VARCHAR(5000) NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "LessonPlan_pkey" PRIMARY KEY ("lessonId")
);

CREATE TABLE "LessonPlanTemplate" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "title" VARCHAR(150) NOT NULL DEFAULT '',
    "objectives" VARCHAR(2000) NOT NULL DEFAULT '',
    "steps" JSONB NOT NULL DEFAULT '[]',
    "content" VARCHAR(10000) NOT NULL DEFAULT '',
    "preparation" VARCHAR(2000) NOT NULL DEFAULT '',
    "studentNotes" VARCHAR(5000) NOT NULL DEFAULT '',
    "teacherNote" VARCHAR(5000) NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "LessonPlanTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ClassSyllabus" (
    "classId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "overview" VARCHAR(10000) NOT NULL DEFAULT '',
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ClassSyllabus_pkey" PRIMARY KEY ("classId")
);

CREATE UNIQUE INDEX "LessonPlan_workspaceId_lessonId_key" ON "LessonPlan"("workspaceId", "lessonId");
CREATE INDEX "LessonPlanTemplate_workspaceId_updatedAt_idx" ON "LessonPlanTemplate"("workspaceId", "updatedAt");
CREATE UNIQUE INDEX "LessonPlanTemplate_workspaceId_id_key" ON "LessonPlanTemplate"("workspaceId", "id");
CREATE UNIQUE INDEX "ClassSyllabus_workspaceId_classId_key" ON "ClassSyllabus"("workspaceId", "classId");

ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Xóa buổi nháp thì giáo án đi theo (giống LessonPrivateNote).
ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LessonPlanTemplate" ADD CONSTRAINT "LessonPlanTemplate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSyllabus" ADD CONSTRAINT "ClassSyllabus_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSyllabus" ADD CONSTRAINT "ClassSyllabus_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- --- 2. Ràng buộc (lớp chặn cuối; service kiểm bằng Zod trước) ---------------
ALTER TABLE "LessonPlan"
  ADD CONSTRAINT "lesson_plan_steps" CHECK (jsonb_typeof("steps") = 'array' AND jsonb_array_length("steps") <= 20),
  ADD CONSTRAINT "lesson_plan_version" CHECK ("version" >= 0);
ALTER TABLE "LessonPlanTemplate"
  ADD CONSTRAINT "plan_template_steps" CHECK (jsonb_typeof("steps") = 'array' AND jsonb_array_length("steps") <= 20),
  ADD CONSTRAINT "plan_template_name" CHECK (length(btrim("name")) > 0);
CREATE TRIGGER lesson_plan_immutable BEFORE UPDATE ON "LessonPlan" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'lessonId', 'createdById');
CREATE TRIGGER plan_template_immutable BEFORE UPDATE ON "LessonPlanTemplate" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'createdById');
CREATE TRIGGER class_syllabus_immutable BEFORE UPDATE ON "ClassSyllabus" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId');

-- Q08: tối đa 30 mẫu mỗi workspace. Khóa theo workspace để hai lệnh tạo song
-- song không cùng vượt trần.
CREATE OR REPLACE FUNCTION m04_plan_template_limit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('plan_template:' || NEW."workspaceId"));
  IF (SELECT count(*) FROM "LessonPlanTemplate" t WHERE t."workspaceId" = NEW."workspaceId") >= 30 THEN
    RAISE EXCEPTION 'M04_PLAN_TEMPLATE_LIMIT' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER plan_template_limit BEFORE INSERT ON "LessonPlanTemplate" FOR EACH ROW
  EXECUTE FUNCTION m04_plan_template_limit();

-- --- 3. RLS: giáo viên (và worker) theo workspace ----------------------------
ALTER TABLE "LessonPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LessonPlan" FORCE ROW LEVEL SECURITY;
ALTER TABLE "LessonPlanTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LessonPlanTemplate" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ClassSyllabus" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClassSyllabus" FORCE ROW LEVEL SECURITY;

CREATE POLICY "lessonplan_workspace" ON "LessonPlan" FOR ALL
  USING ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer())
  WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer());
CREATE POLICY "lessonplantemplate_workspace" ON "LessonPlanTemplate" FOR ALL
  USING ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer())
  WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer());
CREATE POLICY "classsyllabus_workspace" ON "ClassSyllabus" FOR ALL
  USING ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer())
  WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer());
-- Owner (migration, test) đọc được để đối soát — giống các bảng M04 khác.
CREATE POLICY "lessonplan_owner_lookup" ON "LessonPlan" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY "lessonplantemplate_owner_lookup" ON "LessonPlanTemplate" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY "classsyllabus_owner_lookup" ON "ClassSyllabus" FOR SELECT TO CURRENT_USER USING (true);

GRANT SELECT, INSERT, UPDATE ON "LessonPlan", "ClassSyllabus" TO qllh_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "LessonPlanTemplate" TO qllh_app;

-- --- 4. Q07: chuyển Lesson.plan vào LessonPlan.content -----------------------
-- Chạy bằng owner nên tạm NO FORCE để chèn qua RLS rồi bật lại.
ALTER TABLE "LessonPlan" NO FORCE ROW LEVEL SECURITY;
INSERT INTO "LessonPlan" ("lessonId", "workspaceId", "content", "createdById", "updatedById", "version", "createdAt", "updatedAt")
SELECT l.id, l."workspaceId", l.plan, l."createdById", l."createdById", 1, l."createdAt", now()
FROM "Lesson" l
WHERE l.plan IS NOT NULL AND btrim(l.plan) <> '';
ALTER TABLE "LessonPlan" FORCE ROW LEVEL SECURITY;

-- Projection lịch của học viên trả cột plan: dựng lại không có cột này (giáo án
-- đọc qua member_lesson_plans). Thân hàm giữ nguyên M03 (M03-D08).
DROP FUNCTION IF EXISTS member_lessons(timestamptz, timestamptz);
CREATE FUNCTION member_lessons(p_from timestamptz, p_to timestamptz)
RETURNS TABLE (
  id text, code text, "workspaceId" text, "classId" text, "membershipId" text,
  "membershipStatus" "MembershipStatus", title text, "startsAt" timestamptz, "endsAt" timestamptz,
  timezone text, mode "LessonMode", location text, "hasMeetingLink" boolean,
  kind "LessonKind", status "LessonStatus", "cancelReason" text, version integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT l.id, l.code, l."workspaceId", l."classId", m.id, m.status, l.title, l."startsAt", l."endsAt",
    l.timezone, l.mode, l.location, l."meetingUrlCipher" IS NOT NULL,
    l.kind, l.status, l."cancelReason", l.version
  FROM "Membership" m
  JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
  CROSS JOIN LATERAL m03_episode_window(m.id) w
  JOIN "Lesson" l ON l."classId" = m."classId"
  WHERE ws."userId" = NULLIF(current_setting('app.user_id', true), '')
    AND p_to > p_from AND p_to - p_from <= interval '400 days'
    AND l."startsAt" >= p_from AND l."startsAt" < p_to
    AND l.status <> 'DRAFT' AND l."publishedAt" IS NOT NULL
    AND w."startAt" IS NOT NULL AND l."startsAt" >= w."startAt"
    AND (w."endAt" IS NULL OR l."startsAt" < w."endAt")
  ORDER BY l."startsAt", l.id
$$;
REVOKE ALL ON FUNCTION member_lessons(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION member_lessons(timestamptz, timestamptz) TO qllh_app;

ALTER TABLE "Lesson" DROP COLUMN "plan";

-- --- 5. Projection cho học viên (Q06) ----------------------------------------
-- Cùng quyền đọc với tài liệu (m04_member_access): LIVE khi đang học/tạm nghỉ;
-- SNAPSHOT khi đã kết thúc và giữ tài liệu — chỉ các buổi trước lúc kết thúc.
-- Chỉ buổi đã công bố và chưa hủy; KHÔNG BAO GIỜ trả `teacherNote`.
CREATE OR REPLACE FUNCTION member_lesson_plans(p_membership_id text)
RETURNS TABLE (
  "lessonId" text, code text, "lessonTitle" text, "startsAt" timestamptz, "endsAt" timestamptz,
  timezone text, status "LessonStatus", "hasPlan" boolean,
  title text, objectives text, steps jsonb, content text, preparation text, "studentNotes" text,
  "updatedAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT l.id, l.code, l.title::text, l."startsAt", l."endsAt", l.timezone::text, l.status,
    p."lessonId" IS NOT NULL,
    COALESCE(p.title, '')::text, COALESCE(p.objectives, '')::text, COALESCE(p.steps, '[]'::jsonb),
    COALESCE(p.content, '')::text, COALESCE(p.preparation, '')::text, COALESCE(p."studentNotes", '')::text,
    p."updatedAt"
  FROM m04_member_access(p_membership_id) acc
  JOIN "Lesson" l ON l."classId" = acc."classId"
  LEFT JOIN "LessonPlan" p ON p."lessonId" = l.id
  WHERE acc.mode IN ('LIVE', 'SNAPSHOT')
    AND l.status IN ('SCHEDULED', 'COMPLETED') AND l."publishedAt" IS NOT NULL
    AND (acc.mode = 'LIVE' OR l."startsAt" < acc."completedAt")
  ORDER BY l."startsAt", l.id
$$;

CREATE OR REPLACE FUNCTION member_class_syllabus(p_membership_id text)
RETURNS TABLE ("classId" text, "className" text, overview text, "updatedAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT c.id, c.name::text, COALESCE(s.overview, '')::text, s."updatedAt"
  FROM m04_member_access(p_membership_id) acc
  JOIN "Classroom" c ON c.id = acc."classId"
  LEFT JOIN "ClassSyllabus" s ON s."classId" = c.id
  WHERE acc.mode IN ('LIVE', 'SNAPSHOT')
$$;

REVOKE ALL ON FUNCTION member_lesson_plans(text), member_class_syllabus(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION member_lesson_plans(text), member_class_syllabus(text) TO qllh_app;
