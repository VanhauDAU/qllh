-- Tích hợp Google Meet giai đoạn 1 (ADR 0008, google-meet-thiet-ke-chi-tiet.md
-- mục 5): kết nối Google theo workspace, tách khỏi đăng nhập; link Meet đi
-- qua đúng cột `meetingUrlCipher` của lớp/buổi.

CREATE TYPE "IntegrationProvider" AS ENUM ('GOOGLE');
CREATE TYPE "IntegrationStatus" AS ENUM ('ACTIVE', 'NEEDS_RECONNECT');
CREATE TYPE "MeetingProvider" AS ENUM ('MANUAL', 'GOOGLE_MEET');

-- --- 5.1 Kết nối (mỗi workspace tối đa một kết nối mỗi nhà cung cấp) --------
CREATE TABLE "WorkspaceIntegration" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "provider" "IntegrationProvider" NOT NULL,
  "status" "IntegrationStatus" NOT NULL DEFAULT 'ACTIVE',
  "externalSubject" VARCHAR(255) NOT NULL,
  "externalEmail" VARCHAR(320) NOT NULL,
  "grantedScopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "refreshTokenCipher" BYTEA,
  "refreshTokenKeyVer" INTEGER,
  "connectionVersion" INTEGER NOT NULL DEFAULT 1,
  "connectedById" TEXT NOT NULL,
  "connectedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastUsedAt" TIMESTAMPTZ,
  "lastErrorCode" VARCHAR(50),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "WorkspaceIntegration_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workspace_integration_active_token" CHECK ("status" <> 'ACTIVE' OR "refreshTokenCipher" IS NOT NULL),
  CONSTRAINT "workspace_integration_token_key" CHECK (("refreshTokenCipher" IS NULL) = ("refreshTokenKeyVer" IS NULL)),
  CONSTRAINT "workspace_integration_version" CHECK ("connectionVersion" >= 1)
);
CREATE UNIQUE INDEX "WorkspaceIntegration_workspaceId_provider_key" ON "WorkspaceIntegration"("workspaceId", "provider");
CREATE INDEX "WorkspaceIntegration_connectedById_idx" ON "WorkspaceIntegration"("connectedById");
ALTER TABLE "WorkspaceIntegration" ADD CONSTRAINT "WorkspaceIntegration_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkspaceIntegration" ADD CONSTRAINT "WorkspaceIntegration_connectedById_fkey"
  FOREIGN KEY ("connectedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- --- 5.2 Phiên kết nối OAuth ngắn hạn (state + PKCE, dùng một lần) ----------
CREATE TABLE "OAuthConnectState" (
  "id" VARCHAR(64) NOT NULL,
  "userId" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "provider" "IntegrationProvider" NOT NULL,
  "codeVerifierCipher" BYTEA NOT NULL,
  "codeVerifierKeyVer" INTEGER NOT NULL,
  "returnTo" VARCHAR(300) NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "consumedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OAuthConnectState_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oauth_state_return_to" CHECK ("returnTo" LIKE '/giaovien%'),
  CONSTRAINT "oauth_state_ttl" CHECK ("expiresAt" > "createdAt" AND "expiresAt" <= "createdAt" + interval '10 minutes')
);
CREATE INDEX "OAuthConnectState_expiresAt_idx" ON "OAuthConnectState"("expiresAt");
CREATE INDEX "OAuthConnectState_userId_idx" ON "OAuthConnectState"("userId");
ALTER TABLE "OAuthConnectState" ADD CONSTRAINT "OAuthConnectState_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OAuthConnectState" ADD CONSTRAINT "OAuthConnectState_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- --- 5.3 Cột nguồn link trên lớp và buổi -----------------------------------
-- `meetOwnerEmail`: email tài khoản Google chủ phòng lúc tạo, để hiện nhãn
-- "Google Meet · email" đúng chủ phòng kể cả sau khi đổi tài khoản (GM-D08).
ALTER TABLE "Classroom"
  ADD COLUMN "meetingProvider" "MeetingProvider" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "meetSpaceName" VARCHAR(200),
  ADD COLUMN "meetOwnerEmail" VARCHAR(320),
  ADD CONSTRAINT "classroom_meet_link" CHECK (
    "meetingProvider" = 'MANUAL'
    OR ("meetingUrlCipher" IS NOT NULL AND "meetSpaceName" IS NOT NULL)),
  ADD CONSTRAINT "classroom_meet_manual" CHECK (
    "meetingProvider" = 'GOOGLE_MEET' OR ("meetSpaceName" IS NULL AND "meetOwnerEmail" IS NULL));
ALTER TABLE "Lesson"
  ADD COLUMN "meetingProvider" "MeetingProvider" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "meetSpaceName" VARCHAR(200),
  ADD COLUMN "meetOwnerEmail" VARCHAR(320),
  ADD CONSTRAINT "lesson_meet_link" CHECK (
    "meetingProvider" = 'MANUAL'
    OR ("meetingUrlCipher" IS NOT NULL AND "meetSpaceName" IS NOT NULL)),
  ADD CONSTRAINT "lesson_meet_manual" CHECK (
    "meetingProvider" = 'GOOGLE_MEET' OR ("meetSpaceName" IS NULL AND "meetOwnerEmail" IS NULL));

-- --- 5.4 RLS ------------------------------------------------------------------
ALTER TABLE "WorkspaceIntegration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorkspaceIntegration" FORCE ROW LEVEL SECURITY;
ALTER TABLE "OAuthConnectState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OAuthConnectState" FORCE ROW LEVEL SECURITY;

-- Giáo viên chủ workspace: đọc/ghi hàng của workspace mình. Workspace đã được
-- service resolve phía server (không nhận từ client); kiểm thêm chủ sở hữu.
CREATE POLICY "workspace_integration_teacher" ON "WorkspaceIntegration" FOR ALL
USING (
  current_setting('app.actor_role', true) = 'TEACHER'
  AND "workspaceId" = current_setting('app.workspace_id', true)
  AND EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = "workspaceId"
    AND w."ownerId" = current_setting('app.user_id', true)))
WITH CHECK (
  current_setting('app.actor_role', true) = 'TEACHER'
  AND "workspaceId" = current_setting('app.workspace_id', true)
  AND EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = "workspaceId"
    AND w."ownerId" = current_setting('app.user_id', true)));
-- Worker có workspace: đọc và cập nhật trạng thái (làm mới token, NEEDS_RECONNECT).
CREATE POLICY "workspace_integration_system_read" ON "WorkspaceIntegration" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM'
  AND "workspaceId" = current_setting('app.workspace_id', true));
CREATE POLICY "workspace_integration_system_update" ON "WorkspaceIntegration" FOR UPDATE
USING (current_setting('app.actor_role', true) = 'SYSTEM'
  AND "workspaceId" = current_setting('app.workspace_id', true))
WITH CHECK (current_setting('app.actor_role', true) = 'SYSTEM'
  AND "workspaceId" = current_setting('app.workspace_id', true));

CREATE POLICY "oauth_state_teacher" ON "OAuthConnectState" FOR ALL
USING (current_setting('app.actor_role', true) = 'TEACHER'
  AND "userId" = current_setting('app.user_id', true)
  AND "workspaceId" = current_setting('app.workspace_id', true))
WITH CHECK (current_setting('app.actor_role', true) = 'TEACHER'
  AND "userId" = current_setting('app.user_id', true)
  AND "workspaceId" = current_setting('app.workspace_id', true));
-- Job dọn hằng giờ: chỉ xóa hàng đã hết hạn.
CREATE POLICY "oauth_state_system_cleanup" ON "OAuthConnectState" FOR DELETE
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND "expiresAt" < now());
CREATE POLICY "oauth_state_system_scan" ON "OAuthConnectState" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND "expiresAt" < now());

-- Admin không đọc bảng; chỉ thống kê số kết nối theo trạng thái (mục 5.4).
DO $$
BEGIN
  EXECUTE format('CREATE POLICY "workspace_integration_owner_lookup" ON "WorkspaceIntegration" FOR SELECT TO %I USING (true)', current_user);
END $$;
CREATE OR REPLACE FUNCTION integration_connection_counts()
RETURNS TABLE (provider "IntegrationProvider", status "IntegrationStatus", total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT i.provider, i.status, count(*) FROM "WorkspaceIntegration" i
  WHERE current_setting('app.actor_role', true) = 'ADMIN'
  GROUP BY i.provider, i.status
$$;
REVOKE ALL ON FUNCTION integration_connection_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION integration_connection_counts() TO qllh_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON "WorkspaceIntegration", "OAuthConnectState" TO qllh_app;
